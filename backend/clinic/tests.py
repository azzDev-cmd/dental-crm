import hashlib
import hmac
import json
import time
from datetime import date, datetime, timedelta
from decimal import Decimal
from unittest.mock import patch
from urllib.parse import urlencode

from django.core.management import call_command
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import (
    Appointment,
    ChatMessage,
    Clinic,
    ClinicMember,
    ClinicProfile,
    ClinicSubscription,
    DentalService,
    Patient,
    Payment,
    PromoBanner,
    SUBSCRIPTION_PLANS,
    StaffAuthSession,
    StaffLoginOTP,
    SubscriptionInvoice,
    Treatment,
)
from .telegram import TelegramError


class AppointmentEditCancelTests(APITestCase):
    def setUp(self):
        self.patient = Patient.objects.create(
            first_name='Test',
            last_name='Patient',
            phone='+998900000001'
        )
        self.appointment = Appointment.objects.create(
            patient=self.patient,
            appointment_time=timezone.now() + timedelta(days=1),
            complaint_or_note='Initial note'
        )
        self.treatment = Treatment.objects.create(
            appointment=self.appointment,
            procedure_name='Cleaning',
            price=Decimal('100000'),
            status=Treatment.Status.PLANNED
        )
        self.appointment_url = reverse(
            'appointment-detail',
            kwargs={'pk': self.appointment.pk}
        )

    def test_patch_updates_appointment_and_its_treatment(self):
        new_time = timezone.now() + timedelta(days=2)
        response = self.client.patch(
            self.appointment_url,
            {
                'appointment_time': new_time.isoformat(),
                'complaint_or_note': 'Updated note',
                'treatment_id': self.treatment.pk,
                'procedure_name': 'Filling',
                'price': '150000.00'
            },
            format='json'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.appointment.refresh_from_db()
        self.treatment.refresh_from_db()
        self.assertEqual(self.appointment.complaint_or_note, 'Updated note')
        self.assertEqual(self.treatment.procedure_name, 'Filling')
        self.assertEqual(self.treatment.price, Decimal('150000.00'))

    def test_cancel_marks_appointment_and_planned_treatment_cancelled(self):
        response = self.client.post(
            reverse('appointment-cancel', kwargs={'pk': self.appointment.pk})
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.appointment.refresh_from_db()
        self.treatment.refresh_from_db()
        self.assertEqual(self.appointment.status, Appointment.Status.CANCELLED)
        self.assertEqual(self.treatment.status, Treatment.Status.CANCELLED)

    def test_paid_treatment_cannot_be_edited_and_update_rolls_back(self):
        Payment.objects.create(
            patient=self.patient,
            appointment=self.appointment,
            treatment=self.treatment,
            amount_paid=Decimal('100000.00')
        )
        response = self.client.patch(
            self.appointment_url,
            {
                'complaint_or_note': 'Should roll back',
                'treatment_id': self.treatment.pk,
                'procedure_name': 'Changed service',
                'price': '200000.00'
            },
            format='json'
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.appointment.refresh_from_db()
        self.treatment.refresh_from_db()
        self.assertEqual(self.appointment.complaint_or_note, 'Initial note')
        self.assertEqual(self.treatment.procedure_name, 'Cleaning')
        self.assertEqual(self.treatment.price, Decimal('100000.00'))


@override_settings(
    TELEGRAM_BOT_TOKEN='123456:unit-test-token',
    TELEGRAM_ADMIN_IDS=frozenset({42}),
    TELEGRAM_WEBHOOK_SECRET='test-webhook-secret',
)
class TelegramReminderTests(APITestCase):
    def setUp(self):
        self.patient = Patient.objects.create(
            first_name='Reminder',
            last_name='Patient',
            phone='+998900000042',
            telegram_chat_id=1234,
        )
        self.appointment = Appointment.objects.create(
            patient=self.patient,
            appointment_time=timezone.now() + timedelta(days=1),
        )
        self.reminder_url = reverse(
            'appointment-send-reminder',
            kwargs={'pk': self.appointment.pk}
        )

    def make_init_data(self, user_id=42, username='', start_param=''):
        user_payload = {'id': user_id}
        if username:
            user_payload['username'] = username
        data = {
            'auth_date': str(int(time.time())),
            'user': json.dumps(user_payload),
        }
        if start_param:
            data['start_param'] = start_param
        data_check_string = '\n'.join(
            f'{key}={value}' for key, value in sorted(data.items())
        )
        secret_key = hmac.new(
            b'WebAppData',
            b'123456:unit-test-token',
            hashlib.sha256,
        ).digest()
        data['hash'] = hmac.new(
            secret_key,
            data_check_string.encode(),
            hashlib.sha256,
        ).hexdigest()
        return urlencode(data)

    @patch('clinic.views.send_telegram_message')
    def test_reminder_requires_verified_mini_app_data(self, send_message):
        response = self.client.post(self.reminder_url, {}, format='json')

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        send_message.assert_not_called()

    @patch('clinic.views.send_telegram_message')
    def test_reminder_rejects_non_allowlisted_mini_app_user(self, send_message):
        response = self.client.post(
            self.reminder_url,
            {},
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=self.make_init_data(user_id=99),
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        send_message.assert_not_called()

    @patch('clinic.views.send_telegram_message', side_effect=TelegramError)
    def test_failed_telegram_send_does_not_mark_reminder_sent(self, send_message):
        response = self.client.post(
            self.reminder_url,
            {},
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=self.make_init_data(),
        )

        self.assertEqual(response.status_code, status.HTTP_502_BAD_GATEWAY)
        self.appointment.refresh_from_db()
        self.assertIsNone(self.appointment.reminder_sent_at)
        send_message.assert_called_once()

    @patch('clinic.views.send_telegram_message')
    def test_reminder_sends_once_and_records_status(self, send_message):
        init_data = self.make_init_data()
        response = self.client.post(
            self.reminder_url,
            {},
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNotNone(response.data['reminder_sent_at'])
        self.assertIsNotNone(response.data['reminded_at'])
        self.assertTrue(response.data['is_reminded'])
        send_message.assert_called_once()
        self.appointment.refresh_from_db()
        self.assertEqual(self.appointment.reminder_sent_to_chat_id, 1234)

        repeated_response = self.client.post(
            self.reminder_url,
            {},
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
        )
        self.assertEqual(repeated_response.status_code, status.HTTP_409_CONFLICT)
        send_message.assert_called_once()

        # Rescheduling the appointment clears reminder status so a new reminder can be sent
        reschedule_res = self.client.patch(
            reverse('appointment-detail', kwargs={'pk': self.appointment.pk}),
            {'appointment_time': (timezone.now() + timedelta(days=2)).isoformat()},
            format='json',
        )
        self.assertEqual(reschedule_res.status_code, status.HTTP_200_OK)
        self.assertIsNone(reschedule_res.data['reminder_sent_at'])
        self.assertFalse(reschedule_res.data['is_reminded'])

    @override_settings(TELEGRAM_BOT_USERNAME='@test_dental_bot')
    def test_generate_patient_telegram_link_strips_at_prefix(self):
        self.patient.telegram_chat_id = None
        self.patient.save(update_fields=['telegram_chat_id'])

        response = self.client.post(
            reverse('patient-telegram-link', kwargs={'pk': self.patient.pk}),
            {},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(
            response.data['link'].startswith('https://t.me/test_dental_bot?start=')
        )
        self.assertEqual(response.data['bot_username'], 'test_dental_bot')
        self.patient.refresh_from_db()
        self.assertTrue(self.patient.telegram_link_token)
        self.assertIsNotNone(self.patient.telegram_link_expires_at)

    @patch('clinic.telegram_views.send_telegram_message')
    def test_webhook_links_patient_by_username_on_plain_start(self, send_message):
        self.patient.telegram_chat_id = None
        self.patient.telegram_username = 'plain_start_user'
        self.patient.save(update_fields=['telegram_chat_id', 'telegram_username'])

        response = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': '/start',
                    'chat': {'id': 7788, 'type': 'private'},
                    'from': {'id': 7788, 'username': 'Plain_Start_User'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.json()['linked'])
        self.patient.refresh_from_db()
        self.assertEqual(self.patient.telegram_chat_id, 7788)
        send_message.assert_called_once()

    @patch('clinic.telegram_views.send_telegram_message')
    def test_webhook_links_patient_using_unexpired_start_token(self, send_message):
        self.patient.telegram_chat_id = None
        self.patient.telegram_link_token = 'one-time-patient-token'
        self.patient.telegram_link_expires_at = timezone.now() + timedelta(minutes=30)
        self.patient.save(update_fields=[
            'telegram_chat_id',
            'telegram_link_token',
            'telegram_link_expires_at',
        ])

        response = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': '/start one-time-patient-token',
                    'chat': {'id': 5678, 'type': 'private'},
                    'from': {'id': 5678, 'username': 'reminder_patient'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.json()['linked'])
        self.patient.refresh_from_db()
        self.assertEqual(self.patient.telegram_chat_id, 5678)
        self.assertEqual(self.patient.telegram_username, 'reminder_patient')
        send_message.assert_called_once()

    @override_settings(TELEGRAM_WEBHOOK_SECRET='')
    @patch('clinic.telegram_views.send_telegram_message')
    def test_webhook_works_with_derived_secret_and_equals_start_format(self, send_message):
        from clinic.telegram import get_webhook_secret

        self.patient.telegram_chat_id = None
        self.patient.telegram_link_token = 'equals-token-123'
        self.patient.telegram_link_expires_at = timezone.now() + timedelta(minutes=30)
        self.patient.save(update_fields=[
            'telegram_chat_id',
            'telegram_link_token',
            'telegram_link_expires_at',
        ])

        response = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': '/start=equals-token-123',
                    'chat': {'id': 9101, 'type': 'private'},
                    'from': {'id': 9101, 'username': 'equals_user'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN=get_webhook_secret(),
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.json()['linked'])
        self.patient.refresh_from_db()
        self.assertEqual(self.patient.telegram_chat_id, 9101)
        self.assertEqual(self.patient.telegram_username, 'equals_user')
        send_message.assert_called_once()

    @override_settings(TELEGRAM_BOT_USERNAME='')
    @patch('clinic.telegram.telegram_api_request', return_value={'username': 'fetched_clinic_bot'})
    def test_generate_telegram_link_falls_back_to_get_me_username(self, api_request):
        from clinic.telegram import _BOT_USERNAME_CACHE
        _BOT_USERNAME_CACHE.clear()
        response = self.client.post(
            reverse('patient-telegram-link', kwargs={'pk': self.patient.pk}),
            {},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['bot_username'], 'fetched_clinic_bot')
        self.assertTrue(response.data['link'].startswith('https://t.me/fetched_clinic_bot?start='))
        api_request.assert_called_once_with('getMe', {}, timeout=3)

    def test_link_webapp_connects_patient_using_signed_start_param(self):
        self.patient.telegram_chat_id = None
        self.patient.telegram_link_token = 'webapp-start-token'
        self.patient.telegram_link_expires_at = timezone.now() + timedelta(minutes=30)
        self.patient.save(update_fields=[
            'telegram_chat_id',
            'telegram_link_token',
            'telegram_link_expires_at',
        ])

        init_data = self.make_init_data(user_id=654321, username='miniapp_patient', start_param='webapp-start-token')
        response = self.client.post(
            reverse('telegram-link-webapp'),
            data=json.dumps({'start_param': 'webapp-start-token'}),
            content_type='application/json',
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.json()['linked'])
        self.assertEqual(response.json()['patient_id'], self.patient.id)
        self.patient.refresh_from_db()
        self.assertEqual(self.patient.telegram_chat_id, 654321)
        self.assertEqual(self.patient.telegram_username, 'miniapp_patient')


class DemoPatientCommandsTests(APITestCase):
    def setUp(self):
        self.real_patient = Patient.objects.create(
            first_name='Haqiqiy',
            last_name='Bemor',
            phone='+998901112233',
            medical_notes='Allergiya yoq',
        )
        self.real_appointment = Appointment.objects.create(
            patient=self.real_patient,
            appointment_time=timezone.now() + timedelta(days=1),
        )

    def test_seed_demo_patients_is_idempotent_and_creates_25_patients(self):
        call_command('seed_demo_patients')
        demo_qs = Patient.objects.filter(medical_notes__contains='[DEMO_SEED]')
        self.assertEqual(demo_qs.count(), 25)
        self.assertEqual(Patient.objects.count(), 26)

        # Running a second time must not raise duplicate errors or add extra rows
        call_command('seed_demo_patients')
        self.assertEqual(demo_qs.count(), 25)
        self.assertEqual(Patient.objects.count(), 26)

    def test_clear_demo_patients_deletes_only_demo_patients_and_preserves_real_ones(self):
        call_command('seed_demo_patients')
        demo_patient = Patient.objects.filter(medical_notes__contains='[DEMO_SEED]').first()
        demo_appointment = Appointment.objects.create(
            patient=demo_patient,
            appointment_time=timezone.now() + timedelta(days=2),
        )
        Treatment.objects.create(
            appointment=demo_appointment,
            procedure_name='Demo cleaning',
            price=Decimal('100000.00'),
        )
        Payment.objects.create(
            patient=demo_patient,
            appointment=demo_appointment,
            amount_paid=Decimal('100000.00'),
        )

        call_command('clear_demo_patients')

        self.assertEqual(
            Patient.objects.filter(medical_notes__contains='[DEMO_SEED]').count(),
            0,
        )
        self.assertTrue(Patient.objects.filter(pk=self.real_patient.pk).exists())
        self.assertTrue(Appointment.objects.filter(pk=self.real_appointment.pk).exists())
        self.assertFalse(Appointment.objects.filter(pk=demo_appointment.pk).exists())
        self.assertEqual(Payment.objects.count(), 0)
        self.assertEqual(Treatment.objects.count(), 0)


class PatientDetailEndpointTests(APITestCase):
    def setUp(self):
        self.patient = Patient.objects.create(
            first_name='Azizbek',
            last_name='Aliyev',
            phone='+998944668600',
            telegram_username='azizbek_demo',
            medical_notes='Allergiya yoq',
        )
        self.appointment = Appointment.objects.create(
            patient=self.patient,
            appointment_time=timezone.now() + timedelta(days=1),
            complaint_or_note='Tekshiruv',
        )
        self.paid_treatment = Treatment.objects.create(
            appointment=self.appointment,
            procedure_name='Plomba',
            price=Decimal('200000.00'),
            status=Treatment.Status.COMPLETED,
        )
        self.unpaid_treatment = Treatment.objects.create(
            appointment=self.appointment,
            procedure_name='Tish tozalash',
            price=Decimal('150000.00'),
            status=Treatment.Status.PLANNED,
        )
        Payment.objects.create(
            patient=self.patient,
            appointment=self.appointment,
            treatment=self.paid_treatment,
            amount_paid=Decimal('200000.00'),
        )
        Payment.objects.create(
            patient=self.patient,
            amount_paid=Decimal('300000.00'),
        )

    def test_retrieve_patient_detail_returns_all_expected_fields(self):
        response = self.client.get(
            reverse('patient-detail', kwargs={'pk': self.patient.pk})
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], self.patient.pk)
        self.assertEqual(response.data['telegram_username'], 'azizbek_demo')
        self.assertEqual(Decimal(response.data['total_cost']), Decimal('200000.00'))
        self.assertEqual(Decimal(response.data['total_paid']), Decimal('300000.00'))
        self.assertEqual(Decimal(response.data['balance_due']), Decimal('100000.00'))
        self.assertEqual(response.data['unpaid_services_count'], 1)
        self.assertEqual(len(response.data['appointments']), 1)
        self.assertEqual(len(response.data['appointments'][0]['treatments']), 2)
        self.assertEqual(len(response.data['payments']), 2)


class HealthCheckEndpointTests(APITestCase):
    def test_health_check_accepts_get_and_head_without_db_queries(self):
        url = reverse('health-check')
        self.assertEqual(url, '/api/health/')

        with self.assertNumQueries(0):
            get_response = self.client.get(url)
        self.assertEqual(get_response.status_code, status.HTTP_200_OK)
        self.assertEqual(get_response.json(), {'status': 'ok'})

        with self.assertNumQueries(0):
            head_response = self.client.head(url)
        self.assertEqual(head_response.status_code, status.HTTP_200_OK)


class PaymentMethodAndRecalculationTests(APITestCase):
    def setUp(self):
        self.patient = Patient.objects.create(
            first_name='Moliya',
            last_name='Bemor',
            phone='+998901234567',
        )
        self.appointment = Appointment.objects.create(
            patient=self.patient,
            appointment_time=timezone.now(),
            complaint_or_note='Plomba qo‘yish',
        )
        self.treatment = Treatment.objects.create(
            appointment=self.appointment,
            procedure_name='Plomba',
            price=Decimal('200000.00'),
            status=Treatment.Status.COMPLETED,
        )

    def test_payment_methods_saved_on_deposit_and_treatment_payment(self):
        deposit_res = self.client.post(
            reverse('payment-list'),
            {
                'patient': self.patient.pk,
                'amount_paid': '350000.00',
                'payment_method': Payment.PaymentMethod.CARD,
                'note': 'Balans to‘ldirish',
            },
            format='json',
        )
        self.assertEqual(deposit_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(deposit_res.data['payment_method'], 'CARD')

        pay_res = self.client.post(
            reverse('payment-pay-treatment'),
            {
                'treatment_id': self.treatment.pk,
                'payment_method': Payment.PaymentMethod.ONLINE,
            },
            format='json',
        )
        self.assertEqual(pay_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(pay_res.data['payment_method'], 'ONLINE')

        self.patient.refresh_from_db()
        self.assertEqual(self.patient.total_paid, Decimal('350000.00'))
        self.assertEqual(self.patient.balance_due, Decimal('150000.00'))

    def test_top_up_accepts_all_methods_and_rejects_invalid_amount_cleanly(self):
        for method in ('CASH', 'CARD', 'ONLINE'):
            res = self.client.post(
                reverse('payment-list'),
                {
                    'patient': self.patient.pk,
                    'amount_paid': '200000',
                    'payment_method': method,
                    'note': "Balansni to'ldirish",
                },
                format='json',
            )
            self.assertEqual(res.status_code, status.HTTP_201_CREATED)
            self.assertEqual(res.data['payment_method'], method)

        invalid_res = self.client.post(
            reverse('payment-list'),
            {
                'patient': self.patient.pk,
                'amount_paid': '0',
                'payment_method': 'CASH',
            },
            format='json',
        )
        self.assertEqual(invalid_res.status_code, status.HTTP_400_BAD_REQUEST)

        self.patient.refresh_from_db()
        self.assertEqual(self.patient.total_paid, Decimal('600000.00'))
        self.assertEqual(res.data['patient_total_paid'], '600000.00')
        self.assertEqual(res.data['patient_balance_due'], '600000.00')

        detail_res = self.client.get(
            reverse('patient-detail', kwargs={'pk': self.patient.pk})
        )
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(detail_res.data['payments']), 3)
        self.assertEqual(Decimal(detail_res.data['total_paid']), Decimal('600000.00'))
        self.assertEqual(Decimal(detail_res.data['balance_due']), Decimal('600000.00'))

        list_res = self.client.get(reverse('patient-list'))
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        list_items = list_res.data['results'] if isinstance(list_res.data, dict) else list_res.data
        patient_row = next(item for item in list_items if item['id'] == self.patient.pk)
        self.assertEqual(Decimal(patient_row['total_paid']), Decimal('600000.00'))
        self.assertEqual(Decimal(patient_row['balance_due']), Decimal('600000.00'))

    def test_cancelling_paid_appointment_recalculates_balance_and_stats(self):
        self.client.post(
            reverse('payment-list'),
            {
                'patient': self.patient.pk,
                'amount_paid': '300000.00',
                'payment_method': Payment.PaymentMethod.CASH,
            },
            format='json',
        )
        self.client.post(
            reverse('payment-pay-treatment'),
            {
                'treatment_id': self.treatment.pk,
                'payment_method': Payment.PaymentMethod.ONLINE,
            },
            format='json',
        )

        stats_before = self.client.get(reverse('appointment-stats')).data
        self.assertEqual(Decimal(str(stats_before['today']['income'])), Decimal('300000.00'))
        self.assertEqual(stats_before['today']['total_appointments'], 1)

        cancel_res = self.client.post(
            reverse('appointment-cancel', kwargs={'pk': self.appointment.pk})
        )
        self.assertEqual(cancel_res.status_code, status.HTTP_200_OK)

        self.patient.refresh_from_db()
        self.assertEqual(self.patient.balance_due, Decimal('300000.00'))
        self.assertEqual(self.patient.total_paid, Decimal('300000.00'))
        self.assertEqual(self.patient.total_cost, Decimal('0'))

        stats_after = self.client.get(reverse('appointment-stats')).data
        self.assertEqual(Decimal(str(stats_after['today']['income'])), Decimal('300000.00'))
        self.assertEqual(Decimal(str(stats_after['monthly_revenue'])), Decimal('300000.00'))
        self.assertEqual(stats_after['today']['total_appointments'], 0)
        self.assertEqual(stats_after['all_time']['total_appointments'], 0)

    def test_updating_or_cancelling_paid_treatment_updates_balance_and_revenue(self):
        pay_res = self.client.post(
            reverse('payment-pay-treatment'),
            {'treatment_id': self.treatment.pk},
            format='json',
        )
        self.assertEqual(pay_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(pay_res.data['patient_balance_due'], '-200000.00')
        self.assertEqual(pay_res.data['patient_total_paid'], '0.00')

        update_res = self.client.patch(
            reverse('treatment-detail', kwargs={'pk': self.treatment.pk}),
            {'price': '250000.00', 'procedure_name': 'Keng plomba'},
            format='json',
        )
        self.assertEqual(update_res.status_code, status.HTTP_200_OK)
        self.patient.refresh_from_db()
        self.assertEqual(self.patient.balance_due, Decimal('-250000.00'))
        stats_updated = self.client.get(reverse('appointment-stats')).data
        self.assertEqual(Decimal(str(stats_updated['today']['income'])), Decimal('0'))

        cancel_res = self.client.patch(
            reverse('treatment-detail', kwargs={'pk': self.treatment.pk}),
            {'status': Treatment.Status.CANCELLED},
            format='json',
        )
        self.assertEqual(cancel_res.status_code, status.HTTP_200_OK)
        self.patient.refresh_from_db()
        self.assertEqual(self.patient.balance_due, Decimal('0'))
        stats_cancelled = self.client.get(reverse('appointment-stats')).data
        self.assertEqual(Decimal(str(stats_cancelled['today']['income'])), Decimal('0'))

    def test_deleting_paid_treatment_does_not_convert_charge_into_deposit(self):
        self.client.post(
            reverse('payment-pay-treatment'),
            {
                'treatment_id': self.treatment.pk,
                'payment_method': Payment.PaymentMethod.CASH,
            },
            format='json',
        )
        delete_res = self.client.delete(
            reverse('treatment-detail', kwargs={'pk': self.treatment.pk})
        )
        self.assertEqual(delete_res.status_code, status.HTTP_204_NO_CONTENT)
        self.patient.refresh_from_db()
        self.assertEqual(self.patient.total_paid, Decimal('0'))
        self.assertEqual(self.patient.balance_due, Decimal('0'))

    def test_completing_planned_treatment_via_patch_and_complete_action(self):
        planned = Treatment.objects.create(
            appointment=self.appointment,
            procedure_name='Tish tozalash',
            price=Decimal('120000.00'),
            status=Treatment.Status.PLANNED,
        )
        patch_res = self.client.patch(
            reverse('treatment-detail', kwargs={'pk': planned.pk}),
            {'status': Treatment.Status.COMPLETED},
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['status'], Treatment.Status.COMPLETED)
        self.appointment.refresh_from_db()
        self.assertEqual(self.appointment.status, Appointment.Status.COMPLETED)

        planned_second = Treatment.objects.create(
            appointment=self.appointment,
            procedure_name='Rentgen',
            price=Decimal('50000.00'),
            status=Treatment.Status.PLANNED,
        )
        action_res = self.client.post(
            reverse('treatment-complete', kwargs={'pk': planned_second.pk})
        )
        self.assertEqual(action_res.status_code, status.HTTP_200_OK)
        self.assertEqual(action_res.data['status'], Treatment.Status.COMPLETED)

        planned_third = Treatment.objects.create(
            appointment=self.appointment,
            procedure_name='Konsultatsiya',
            price=Decimal('40000.00'),
            status=Treatment.Status.PLANNED,
        )
        alias_res = self.client.patch(
            reverse('treatment-detail', kwargs={'pk': planned_third.pk}),
            {'completed': True},
            format='json',
        )
        self.assertEqual(alias_res.status_code, status.HTTP_200_OK)
        self.assertEqual(alias_res.data['status'], Treatment.Status.COMPLETED)

    def test_editing_unpaid_treatment_price_updates_deduction_and_balance(self):
        self.client.post(
            reverse('payment-list'),
            {
                'patient': self.patient.pk,
                'amount_paid': '100000.00',
                'payment_method': Payment.PaymentMethod.CASH,
            },
            format='json',
        )
        planned = Treatment.objects.create(
            appointment=self.appointment,
            procedure_name='Kanallarni davolash',
            price=Decimal('120000.00'),
            status=Treatment.Status.PLANNED,
        )

        price_res = self.client.patch(
            reverse('treatment-detail', kwargs={'pk': planned.pk}),
            {'price': '150,000'},
            format='json',
        )
        self.assertEqual(price_res.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(price_res.data['price']), Decimal('150000.00'))

        pay_res = self.client.post(
            reverse('payment-pay-treatment'),
            {'treatment_id': planned.pk},
            format='json',
        )
        self.assertEqual(pay_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Decimal(pay_res.data['amount_paid']), Decimal('150000.00'))
        self.assertEqual(pay_res.data['patient_balance_due'], '-50000.00')

        planned.refresh_from_db()
        self.assertEqual(planned.price, Decimal('150000.00'))
        detail_res = self.client.get(reverse('patient-detail', kwargs={'pk': self.patient.pk}))
        matched_tr = next(
            item
            for appt in detail_res.data['appointments']
            for item in appt['treatments']
            if item['id'] == planned.pk
        )
        self.assertTrue(matched_tr['is_paid'])
        self.assertEqual(Decimal(matched_tr['price']), Decimal('150000.00'))

    def test_completing_appointment_marks_all_active_treatments_completed(self):
        extra_appt = Appointment.objects.create(
            patient=self.patient,
            appointment_time=timezone.now() + timedelta(hours=3),
            complaint_or_note='Ikki xizmat',
        )
        t1 = Treatment.objects.create(
            appointment=extra_appt,
            procedure_name='Plomba',
            price=Decimal('150000.00'),
            status=Treatment.Status.PLANNED,
        )
        t2 = Treatment.objects.create(
            appointment=extra_appt,
            procedure_name='Tozalash',
            price=Decimal('100000.00'),
            status=Treatment.Status.PLANNED,
        )
        res = self.client.patch(
            reverse('appointment-change-status', kwargs={'pk': extra_appt.pk}),
            {'status': Appointment.Status.COMPLETED},
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        t1.refresh_from_db()
        t2.refresh_from_db()
        self.assertEqual(t1.status, Treatment.Status.COMPLETED)
        self.assertEqual(t2.status, Treatment.Status.COMPLETED)

    def test_multi_treatment_appointment_completes_only_when_all_treatments_finish(self):
        multi_appt = Appointment.objects.create(
            patient=self.patient,
            appointment_time=timezone.now() + timedelta(hours=4),
        )
        t1 = Treatment.objects.create(
            appointment=multi_appt,
            procedure_name='Rentgen',
            price=Decimal('50000.00'),
            status=Treatment.Status.PLANNED,
        )
        t2 = Treatment.objects.create(
            appointment=multi_appt,
            procedure_name='Plomba',
            price=Decimal('200000.00'),
            status=Treatment.Status.PLANNED,
        )
        self.client.patch(
            reverse('treatment-detail', kwargs={'pk': t1.pk}),
            {'status': Treatment.Status.COMPLETED},
            format='json',
        )
        multi_appt.refresh_from_db()
        self.assertEqual(multi_appt.status, Appointment.Status.PENDING)

        self.client.patch(
            reverse('treatment-detail', kwargs={'pk': t2.pk}),
            {'status': Treatment.Status.COMPLETED},
            format='json',
        )
        multi_appt.refresh_from_db()
        self.assertEqual(multi_appt.status, Appointment.Status.COMPLETED)


class ClinicProfileEndpointTests(APITestCase):
    def test_get_and_patch_shared_clinic_profile(self):
        profile_url = reverse('clinic-profile')
        get_res = self.client.get(profile_url)
        self.assertEqual(get_res.status_code, status.HTTP_200_OK)
        self.assertEqual(get_res.data['doctor_name'], 'Dr. Azizbek')
        self.assertEqual(get_res.data['clinic_name'], 'Dental CRM')

        patch_res = self.client.patch(
            profile_url,
            {
                'doctor_name': 'Dr. Sardor',
                'specialty': 'Ortodont',
                'clinic_name': 'Smile Pro',
                'phone': '+998901112233',
                'telegram_username': '@dr_sardor',
            },
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['doctor_name'], 'Dr. Sardor')
        self.assertEqual(patch_res.data['telegram_username'], 'dr_sardor')

        alias_get = self.client.get(reverse('clinic-profile-alias'))
        self.assertEqual(alias_get.status_code, status.HTTP_200_OK)
        self.assertEqual(alias_get.data['doctor_name'], 'Dr. Sardor')
        self.assertEqual(alias_get.data['specialty'], 'Ortodont')
        self.assertEqual(alias_get.data['clinic_name'], 'Smile Pro')
        self.assertEqual(alias_get.data['phone'], '+998901112233')


class PatientToothEndpointTests(APITestCase):
    def test_patch_and_retrieve_patient_teeth(self):
        patient = Patient.objects.create(
            first_name='Madina',
            last_name='Karimova',
            phone='+998901234500',
        )
        teeth_url = reverse('patient-teeth', kwargs={'pk': patient.pk})

        patch_res = self.client.patch(
            teeth_url,
            {'tooth_number': 16, 'status': 'caries', 'note': 'Chuqur karies'},
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['tooth_number'], 16)
        self.assertEqual(patch_res.data['status'], 'caries')
        self.assertEqual(len(patch_res.data['teeth']), 1)

        post_res = self.client.post(
            teeth_url,
            {'tooth_number': 46, 'status': 'implant', 'note': 'Zimmer'},
            format='json',
        )
        self.assertEqual(post_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(post_res.data['teeth']), 2)

        put_res = self.client.put(
            teeth_url,
            {'tooth_number': '21', 'status': 'CROWN', 'notes': 'Zirkoniy'},
            format='json',
        )
        self.assertEqual(put_res.status_code, status.HTTP_200_OK)
        self.assertEqual(put_res.data['tooth_number'], 21)
        self.assertEqual(put_res.data['status'], 'crown')
        self.assertEqual(put_res.data['note'], 'Zirkoniy')

        detail_res = self.client.get(reverse('patient-detail', kwargs={'pk': patient.pk}))
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        teeth_by_number = {item['tooth_number']: item for item in detail_res.data['teeth']}
        self.assertEqual(teeth_by_number[16]['status'], 'caries')
        self.assertEqual(teeth_by_number[16]['note'], 'Chuqur karies')
        self.assertEqual(teeth_by_number[46]['status'], 'implant')
        self.assertEqual(teeth_by_number[21]['status'], 'crown')
        self.assertEqual(teeth_by_number[21]['note'], 'Zirkoniy')

        invalid_res = self.client.patch(
            teeth_url,
            {'tooth_number': 99, 'status': 'crown'},
            format='json',
        )
        self.assertEqual(invalid_res.status_code, status.HTTP_400_BAD_REQUEST)


class AdminStaticAndTelegramListTests(APITestCase):
    def test_patient_list_exposes_telegram_linked_and_admin_login_renders(self):
        Patient.objects.create(
            first_name='Linked',
            last_name='Patient',
            phone='+998901239999',
            telegram_chat_id=999001,
        )
        list_res = self.client.get(reverse('patient-list'))
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        results = list_res.data['results']
        self.assertEqual(len(results), 1)
        self.assertTrue(results[0]['telegram_linked'])

        admin_res = self.client.get('/admin/login/')
        self.assertEqual(admin_res.status_code, status.HTTP_200_OK)
        self.assertIn('/static/unfold/', admin_res.content.decode('utf-8'))


@override_settings(
    TELEGRAM_BOT_TOKEN='123456:unit-test-token',
    DENTIST_TELEGRAM_IDS=frozenset({42}),
    TELEGRAM_ADMIN_IDS=frozenset({42}),
    TELEGRAM_WEBHOOK_SECRET='test-webhook-secret',
)
class PatientPortalDualModeTests(APITestCase):
    def make_init_data(self, user_id=777001, first_name='Madina', last_name='Aliyeva', username='madina_uz'):
        data = {
            'auth_date': str(int(time.time())),
            'user': json.dumps({
                'id': user_id,
                'first_name': first_name,
                'last_name': last_name,
                'username': username,
            }),
        }
        data_check_string = '\n'.join(
            f'{key}={value}' for key, value in sorted(data.items())
        )
        secret_key = hmac.new(
            b'WebAppData',
            b'123456:unit-test-token',
            hashlib.sha256,
        ).digest()
        data['hash'] = hmac.new(
            secret_key,
            data_check_string.encode(),
            hashlib.sha256,
        ).hexdigest()
        return urlencode(data)

    def test_role_detection_distinguishes_dentist_and_patient(self):
        dentist_res = self.client.get(
            reverse('portal-role'),
            HTTP_X_TELEGRAM_INIT_DATA=self.make_init_data(user_id=42, first_name='Azizbek'),
        )
        self.assertEqual(dentist_res.status_code, status.HTTP_200_OK)
        self.assertEqual(dentist_res.data['role'], 'dentist')
        self.assertTrue(dentist_res.data['in_telegram'])

        patient_res = self.client.get(
            reverse('portal-role'),
            HTTP_X_TELEGRAM_INIT_DATA=self.make_init_data(user_id=777001),
        )
        self.assertEqual(patient_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patient_res.data['role'], 'patient')
        self.assertTrue(patient_res.data['in_telegram'])
        self.assertTrue(Patient.objects.filter(telegram_chat_id=777001).exists())

    @patch('clinic.telegram_views.send_telegram_message')
    def test_plain_start_auto_creates_new_patient_and_recognizes_dentist(self, send_message):
        dentist_res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': '/start',
                    'chat': {'id': 42, 'type': 'private'},
                    'from': {'id': 42, 'first_name': 'Doctor'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(dentist_res.status_code, status.HTTP_200_OK)
        self.assertEqual(dentist_res.json()['role'], 'dentist')
        self.assertFalse(Patient.objects.filter(telegram_chat_id=42).exists())

        patient_res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': '/start',
                    'chat': {'id': 888999, 'type': 'private'},
                    'from': {'id': 888999, 'first_name': 'Sardor', 'last_name': 'Karimov', 'username': 'sardor_k'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(patient_res.status_code, status.HTTP_200_OK)
        self.assertTrue(patient_res.json()['linked'])
        self.assertTrue(patient_res.json()['created'])
        created_patient = Patient.objects.get(telegram_chat_id=888999)
        self.assertEqual(created_patient.first_name, 'Sardor')
        self.assertEqual(created_patient.last_name, 'Karimov')
        self.assertEqual(created_patient.telegram_username, 'sardor_k')
        self.assertIsNone(created_patient.phone)
        self.assertEqual(send_message.call_count, 2)

    def test_portal_me_isolates_patient_and_allows_profile_update(self):
        other = Patient.objects.create(
            first_name='Other',
            last_name='Secret',
            phone='+998901119988',
            telegram_chat_id=999111,
            medical_notes='Maxfiy tibbiy izoh',
        )
        unauth = self.client.get(reverse('portal-me'))
        self.assertEqual(unauth.status_code, status.HTTP_401_UNAUTHORIZED)

        init_data = self.make_init_data(user_id=777002, first_name='Dilnoza', last_name='R')
        me_res = self.client.get(
            reverse('portal-me'),
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
        )
        self.assertEqual(me_res.status_code, status.HTTP_200_OK)
        self.assertNotEqual(me_res.data['patient']['id'], other.id)
        self.assertTrue(me_res.data['patient']['needs_profile_completion'])

        patch_res = self.client.patch(
            reverse('portal-me'),
            {'phone': '+998901234567', 'first_name': 'Dilnoza'},
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_res.data['patient']['phone'], '+998901234567')
        self.assertFalse(patch_res.data['patient']['needs_profile_completion'])

    def test_available_slots_booking_and_topup_flow(self):
        target_date = (timezone.localdate() + timedelta(days=3)).isoformat()
        slots_url = reverse('portal-available-slots') + f'?date={target_date}&duration=30'
        slots_res = self.client.get(slots_url)
        self.assertEqual(slots_res.status_code, status.HTTP_200_OK)
        slot_times = {s['time']: s for s in slots_res.data['slots']}
        self.assertIn('09:00', slot_times)
        self.assertTrue(slot_times['09:00']['available'])
        # Lunch break 13:00-14:00 should not appear as bookable slots
        self.assertNotIn('13:00', slot_times)
        self.assertNotIn('13:30', slot_times)

        init_data = self.make_init_data(user_id=777003, first_name='Jasur', last_name='T')
        book_res = self.client.post(
            reverse('portal-book'),
            {
                'date': target_date,
                'time': '10:00',
                'service_key': 'cleaning',
                'complaint_or_note': 'Tish tozalashga yozilmoqchiman',
                'phone': '+998907654321',
            },
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
        )
        self.assertEqual(book_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(book_res.data['appointment']['status'], Appointment.Status.PENDING)
        self.assertEqual(len(book_res.data['appointment']['treatments']), 1)

        # Booking the same slot again must fail with 409 Conflict
        second_init = self.make_init_data(user_id=777004, first_name='Another', last_name='User')
        conflict_res = self.client.post(
            reverse('portal-book'),
            {'date': target_date, 'time': '10:00', 'service_key': 'checkup'},
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=second_init,
        )
        self.assertEqual(conflict_res.status_code, status.HTTP_409_CONFLICT)

        # Updated slots mark 10:00 as unavailable
        slots_after = self.client.get(slots_url)
        after_map = {s['time']: s for s in slots_after.data['slots']}
        self.assertFalse(after_map['10:00']['available'])

        # Top up patient balance via Payme (demo mode when PAYME_MERCHANT_ID is unset)
        topup_res = self.client.post(
            reverse('portal-topup'),
            {'amount': '250000', 'payment_method': 'ONLINE', 'provider': 'Payme'},
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
        )
        self.assertEqual(topup_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(topup_res.data['mode'], 'demo')
        self.assertFalse(topup_res.data['configured'])
        self.assertIsNone(topup_res.data['payment_url'])
        self.assertTrue(topup_res.data['order_id'].startswith('DENT-'))
        self.assertEqual(topup_res.data['patient_balance_due'], '250000.00')
        self.assertEqual(topup_res.data['payment']['payment_method'], Payment.PaymentMethod.PAYME)
        self.assertEqual(topup_res.data['payment']['status'], Payment.Status.PAID)
        self.assertEqual(topup_res.data['payment']['provider'], 'PAYME')
        self.assertEqual(topup_res.data['payment']['note'], "Payme orqali balans to'ldirish")

        # Top up patient balance via Click (passed directly as payment_method='CLICK')
        click_res = self.client.post(
            reverse('portal-topup'),
            {'amount': '100000', 'payment_method': 'CLICK'},
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
        )
        self.assertEqual(click_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(click_res.data['mode'], 'demo')
        self.assertFalse(click_res.data['configured'])
        self.assertEqual(click_res.data['patient_balance_due'], '350000.00')
        self.assertEqual(click_res.data['payment']['payment_method'], Payment.PaymentMethod.CLICK)
        self.assertEqual(click_res.data['payment']['status'], Payment.Status.PAID)
        self.assertEqual(click_res.data['payment']['provider'], 'CLICK')
        self.assertEqual(click_res.data['payment']['note'], "Click orqali balans to'ldirish")

    def test_completing_appointment_syncs_and_creates_completed_treatments(self):
        dentist_headers = {
            'HTTP_X_TELEGRAM_INIT_DATA': self.make_init_data(user_id=42, first_name='Azizbek'),
        }
        patient = Patient.objects.create(
            first_name='Completion',
            last_name='Patient',
            phone='+998901234000',
        )
        appt_with_treatment = Appointment.objects.create(
            patient=patient,
            appointment_time=timezone.now() + timedelta(hours=2),
            status=Appointment.Status.PENDING,
        )
        planned_tr = Treatment.objects.create(
            appointment=appt_with_treatment,
            procedure_name='Tish tozalash',
            price=Decimal('300000.00'),
            status=Treatment.Status.PLANNED,
        )

        # Completing via /status/ endpoint updates existing treatment and returns full detail
        status_res = self.client.post(
            reverse('appointment-change-status', kwargs={'pk': appt_with_treatment.pk}),
            {'status': Appointment.Status.COMPLETED},
            format='json',
            **dentist_headers,
        )
        self.assertEqual(status_res.status_code, status.HTTP_200_OK)
        self.assertEqual(status_res.data['treatments'][0]['status'], Treatment.Status.COMPLETED)
        self.assertTrue(status_res.data['treatments'][0]['is_completed'])
        planned_tr.refresh_from_db()
        self.assertEqual(planned_tr.status, Treatment.Status.COMPLETED)

        # Appointment created without a Treatment record falls back cleanly without duplicates
        quick_appt = Appointment.objects.create(
            patient=patient,
            appointment_time=timezone.now() + timedelta(hours=4),
            status=Appointment.Status.PENDING,
            complaint_or_note='Ultrazvuk tozalash',
        )
        patch_res = self.client.patch(
            reverse('appointment-detail', kwargs={'pk': quick_appt.pk}),
            {'status': Appointment.Status.COMPLETED, 'price': '150000.00'},
            format='json',
            **dentist_headers,
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(patch_res.data['treatments']), 1)
        self.assertEqual(patch_res.data['treatments'][0]['procedure_name'], 'Ultrazvuk tozalash')
        self.assertEqual(patch_res.data['treatments'][0]['status'], Treatment.Status.COMPLETED)

        # Repeating status update does not duplicate treatment
        self.client.post(
            reverse('appointment-change-status', kwargs={'pk': quick_appt.pk}),
            {'status': Appointment.Status.COMPLETED},
            format='json',
            **dentist_headers,
        )
        self.assertEqual(quick_appt.treatments.count(), 1)

        detail_res = self.client.get(
            reverse('patient-detail', kwargs={'pk': patient.pk}),
            **dentist_headers,
        )
        self.assertEqual(detail_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(detail_res.data['completed_treatments']), 2)

        # Pre-existing COMPLETED appointment without note or treatment backfills on retrieve
        legacy_completed = Appointment.objects.create(
            patient=patient,
            appointment_time=timezone.now() - timedelta(days=1),
            status=Appointment.Status.COMPLETED,
            complaint_or_note='',
        )
        detail_after_legacy = self.client.get(
            reverse('patient-detail', kwargs={'pk': patient.pk}),
            **dentist_headers,
        )
        self.assertEqual(detail_after_legacy.status_code, status.HTTP_200_OK)
        self.assertEqual(len(detail_after_legacy.data['completed_treatments']), 3)
        self.assertEqual(legacy_completed.treatments.count(), 1)
        self.assertEqual(legacy_completed.treatments.first().status, Treatment.Status.COMPLETED)

        # PATCH /api/appointments/<id>/ with an existing PLANNED treatment returns COMPLETED in the same response
        patched_with_existing_tr = Appointment.objects.create(
            patient=patient,
            appointment_time=timezone.now() + timedelta(hours=5),
            status=Appointment.Status.PENDING,
        )
        Treatment.objects.create(
            appointment=patched_with_existing_tr,
            procedure_name='Plomba qo‘yish',
            price=Decimal('220000.00'),
            status=Treatment.Status.PLANNED,
        )
        patch_existing_res = self.client.patch(
            reverse('appointment-detail', kwargs={'pk': patched_with_existing_tr.pk}),
            {'status': Appointment.Status.COMPLETED},
            format='json',
            **dentist_headers,
        )
        self.assertEqual(patch_existing_res.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_existing_res.data['treatments'][0]['status'], Treatment.Status.COMPLETED)
        self.assertTrue(patch_existing_res.data['treatments'][0]['is_completed'])

        # Pre-existing COMPLETED appointment with an unsynced PLANNED treatment auto-syncs on GET /api/patients/<id>/
        stale_completed = Appointment.objects.create(
            patient=patient,
            appointment_time=timezone.now() - timedelta(hours=3),
            status=Appointment.Status.COMPLETED,
        )
        stale_tr = Treatment.objects.create(
            appointment=stale_completed,
            procedure_name='Rentgen',
            price=Decimal('80000.00'),
            status=Treatment.Status.PLANNED,
        )
        resynced_detail = self.client.get(
            reverse('patient-detail', kwargs={'pk': patient.pk}),
            **dentist_headers,
        )
        self.assertEqual(resynced_detail.status_code, status.HTTP_200_OK)
        stale_tr.refresh_from_db()
        self.assertEqual(stale_tr.status, Treatment.Status.COMPLETED)
        self.assertEqual(len(resynced_detail.data['completed_treatments']), 5)

    @patch('clinic.telegram_views.send_telegram_message')
    def test_telegram_start_onboarding_collects_name_and_phone_and_hides_portal_completion(self, send_message):
        chat_id = 777500
        # Step 0: /start asks user to pick a language first
        start_res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': '/start',
                    'chat': {'id': chat_id, 'type': 'private'},
                    'from': {'id': chat_id, 'first_name': 'TgUser', 'username': 'aziz_tg'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(start_res.status_code, status.HTTP_200_OK)
        self.assertEqual(start_res.json()['step'], Patient.OnboardingStep.AWAITING_LANGUAGE)
        lang_buttons = send_message.call_args.kwargs['reply_markup']['inline_keyboard'][0]
        self.assertEqual([btn['callback_data'] for btn in lang_buttons], ['lang:uz', 'lang:ru', 'lang:en'])

        # Step 1: Choosing Russian persists preferred_language='ru' and sends Russian welcome + name prompt
        lang_res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'callback_query': {
                    'id': 'cb-1',
                    'data': 'lang:ru',
                    'from': {'id': chat_id, 'username': 'aziz_tg'},
                    'message': {'chat': {'id': chat_id, 'type': 'private'}},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(lang_res.status_code, status.HTTP_200_OK)
        self.assertEqual(lang_res.json()['language'], 'ru')
        self.assertEqual(lang_res.json()['step'], Patient.OnboardingStep.AWAITING_FULL_NAME)
        self.assertIn('Добро пожаловать в Dentistry', send_message.call_args[0][1])

        # Step 2: Patient sends full name
        name_res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': 'Azizbek Rustamov',
                    'chat': {'id': chat_id, 'type': 'private'},
                    'from': {'id': chat_id, 'username': 'aziz_tg'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(name_res.status_code, status.HTTP_200_OK)
        self.assertEqual(name_res.json()['step'], Patient.OnboardingStep.AWAITING_PHONE)
        patient = Patient.objects.get(telegram_chat_id=chat_id)
        self.assertEqual(patient.first_name, 'Azizbek')
        self.assertEqual(patient.last_name, 'Rustamov')
        self.assertEqual(patient.preferred_language, 'ru')
        self.assertIn('Спасибо, Azizbek', send_message.call_args[0][1])
        self.assertTrue(send_message.call_args.kwargs['reply_markup']['keyboard'][0][0]['request_contact'])

        # Invalid phone keeps onboarding on AWAITING_PHONE
        bad_phone_res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': 'not-a-phone',
                    'chat': {'id': chat_id, 'type': 'private'},
                    'from': {'id': chat_id, 'username': 'aziz_tg'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(bad_phone_res.status_code, status.HTTP_200_OK)
        self.assertEqual(bad_phone_res.json()['step'], Patient.OnboardingStep.AWAITING_PHONE)

        # Step 3: Patient sends phone text -> advances to AWAITING_BIRTH_DATE
        phone_res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': '+998 94 466 86 00',
                    'chat': {'id': chat_id, 'type': 'private'},
                    'from': {'id': chat_id, 'username': 'aziz_tg'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(phone_res.status_code, status.HTTP_200_OK)
        self.assertEqual(phone_res.json()['step'], Patient.OnboardingStep.AWAITING_BIRTH_DATE)
        self.assertEqual(phone_res.json()['language'], 'ru')
        self.assertIn('дату рождения', send_message.call_args[0][1])
        self.assertEqual(
            send_message.call_args.kwargs['reply_markup']['inline_keyboard'][0][0]['callback_data'],
            'onboarding:skip_birth_date',
        )

        # Invalid birth date keeps onboarding on AWAITING_BIRTH_DATE
        bad_birth_res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': '31.02.1995',
                    'chat': {'id': chat_id, 'type': 'private'},
                    'from': {'id': chat_id, 'username': 'aziz_tg'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(bad_birth_res.status_code, status.HTTP_200_OK)
        self.assertEqual(bad_birth_res.json()['step'], Patient.OnboardingStep.AWAITING_BIRTH_DATE)

        # Step 4: Patient sends valid DD.MM.YYYY birth_date
        birth_res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': '15.05.1995',
                    'chat': {'id': chat_id, 'type': 'private'},
                    'from': {'id': chat_id, 'username': 'aziz_tg'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(birth_res.status_code, status.HTTP_200_OK)
        self.assertTrue(birth_res.json()['completed'])
        self.assertEqual(birth_res.json()['language'], 'ru')
        self.assertEqual(birth_res.json()['birth_date'], '1995-05-15')
        patient.refresh_from_db()
        self.assertEqual(patient.phone, '+998944668600')
        self.assertEqual(patient.birth_date, date(1995, 5, 15))
        self.assertEqual(patient.telegram_onboarding_step, Patient.OnboardingStep.NONE)
        self.assertIn('15.05.1995', send_message.call_args[0][1])
        self.assertIn('web_app', send_message.call_args.kwargs['reply_markup']['inline_keyboard'][0][0])

        # Mini App /api/portal/role/ & /api/portal/me/ return preferred_language='ru', birth_date, and complete profile
        init_data = self.make_init_data(user_id=chat_id, first_name='TgUser', username='aziz_tg')
        role_res = self.client.get(reverse('portal-role'), HTTP_X_TELEGRAM_INIT_DATA=init_data)
        self.assertEqual(role_res.status_code, status.HTTP_200_OK)
        self.assertEqual(role_res.data['preferred_language'], 'ru')

        me_res = self.client.get(reverse('portal-me'), HTTP_X_TELEGRAM_INIT_DATA=init_data)
        self.assertEqual(me_res.status_code, status.HTTP_200_OK)
        self.assertFalse(me_res.data['patient']['needs_profile_completion'])
        self.assertEqual(me_res.data['patient']['preferred_language'], 'ru')
        self.assertEqual(me_res.data['patient']['first_name'], 'Azizbek')
        self.assertEqual(me_res.data['patient']['last_name'], 'Rustamov')
        self.assertEqual(me_res.data['patient']['phone'], '+998944668600')
        self.assertEqual(me_res.data['patient']['birth_date'], '1995-05-15')

        # Updating language inside Mini App persists back to Patient.preferred_language
        lang_patch = self.client.patch(
            reverse('portal-me'),
            {'preferred_language': 'en'},
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
        )
        self.assertEqual(lang_patch.status_code, status.HTTP_200_OK)
        self.assertEqual(lang_patch.data['patient']['preferred_language'], 'en')

    @patch('clinic.telegram_views.send_telegram_message')
    def test_telegram_onboarding_single_name_contact_and_phone_merge(self, send_message):
        existing = Patient.objects.create(
            first_name='Clinica',
            last_name='Bemor',
            phone='+998905554433',
            telegram_chat_id=None,
        )
        appt = Appointment.objects.create(
            patient=existing,
            appointment_time=timezone.now() + timedelta(days=1),
            status=Appointment.Status.PENDING,
        )

        chat_id = 777600
        self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': '/start',
                    'chat': {'id': chat_id, 'type': 'private'},
                    'from': {'id': chat_id, 'username': 'single_name_user'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'callback_query': {
                    'id': 'cb-2',
                    'data': 'lang:en',
                    'from': {'id': chat_id, 'username': 'single_name_user'},
                    'message': {'chat': {'id': chat_id, 'type': 'private'}},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': 'Madina',
                    'chat': {'id': chat_id, 'type': 'private'},
                    'from': {'id': chat_id, 'username': 'single_name_user'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        stub = Patient.objects.get(telegram_chat_id=chat_id)
        self.assertEqual(stub.first_name, 'Madina')
        self.assertEqual(stub.last_name, '')
        self.assertEqual(stub.preferred_language, 'en')

        # Sharing Telegram contact with matching existing clinic phone merges cleanly and prompts birth_date if missing
        contact_res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'contact': {'phone_number': '998905554433', 'user_id': chat_id},
                    'chat': {'id': chat_id, 'type': 'private'},
                    'from': {'id': chat_id, 'username': 'single_name_user'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(contact_res.status_code, status.HTTP_200_OK)
        self.assertEqual(contact_res.json()['step'], Patient.OnboardingStep.AWAITING_BIRTH_DATE)
        self.assertFalse(Patient.objects.filter(pk=stub.pk).exists())
        existing.refresh_from_db()
        self.assertEqual(existing.telegram_chat_id, chat_id)
        self.assertEqual(existing.telegram_username, 'single_name_user')
        self.assertEqual(existing.preferred_language, 'en')
        self.assertEqual(existing.telegram_onboarding_step, Patient.OnboardingStep.AWAITING_BIRTH_DATE)
        appt.refresh_from_db()
        self.assertEqual(appt.patient_id, existing.id)

        # Patient skips optional birth_date via inline button
        skip_res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'callback_query': {
                    'id': 'cb-skip-bd',
                    'data': 'onboarding:skip_birth_date',
                    'from': {'id': chat_id, 'username': 'single_name_user'},
                    'message': {'chat': {'id': chat_id, 'type': 'private'}},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(skip_res.status_code, status.HTTP_200_OK)
        self.assertTrue(skip_res.json()['completed'])
        self.assertTrue(skip_res.json()['birth_date_skipped'])
        existing.refresh_from_db()
        self.assertIsNone(existing.birth_date)
        self.assertEqual(existing.telegram_onboarding_step, Patient.OnboardingStep.NONE)

    @patch('clinic.telegram_views.send_telegram_message')
    def test_telegram_start_for_complete_patient_asks_language_then_skips_prompts(self, send_message):
        Patient.objects.create(
            first_name='Kamol',
            last_name='Toshmatov',
            phone='+998911112233',
            birth_date=date(1992, 4, 20),
            telegram_chat_id=777700,
            telegram_username='kamol_t',
        )
        res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': '/start',
                    'chat': {'id': 777700, 'type': 'private'},
                    'from': {'id': 777700, 'username': 'kamol_t'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.json()['step'], Patient.OnboardingStep.AWAITING_LANGUAGE)

        lang_res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'callback_query': {
                    'id': 'cb-3',
                    'data': 'lang:uz',
                    'from': {'id': 777700, 'username': 'kamol_t'},
                    'message': {'chat': {'id': 777700, 'type': 'private'}},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(lang_res.status_code, status.HTTP_200_OK)
        self.assertEqual(lang_res.json()['step'], Patient.OnboardingStep.NONE)
        self.assertIn('Kamol', send_message.call_args[0][1])
        self.assertIn('web_app', send_message.call_args.kwargs['reply_markup']['inline_keyboard'][0][0])

    @patch('clinic.telegram_views.send_telegram_message')
    def test_telegram_onboarding_matches_spaced_phone_and_case_insensitive_start(self, send_message):
        spaced_patient = Patient.objects.create(
            first_name='Dilshod',
            last_name='Karimov',
            phone='+998 94 777 88 99',
            birth_date=date(1990, 1, 15),
            telegram_chat_id=None,
        )
        chat_id = 777800
        start_res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': '/Start',
                    'chat': {'id': chat_id, 'type': 'private'},
                    'from': {'id': chat_id, 'username': 'dilshod_k'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(start_res.status_code, status.HTTP_200_OK)
        self.assertEqual(start_res.json()['step'], Patient.OnboardingStep.AWAITING_LANGUAGE)

        self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': 'uz',
                    'chat': {'id': chat_id, 'type': 'private'},
                    'from': {'id': chat_id, 'username': 'dilshod_k'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': 'Dilshod Karimov',
                    'chat': {'id': chat_id, 'type': 'private'},
                    'from': {'id': chat_id, 'username': 'dilshod_k'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        done_res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'text': '+998947778899',
                    'chat': {'id': chat_id, 'type': 'private'},
                    'from': {'id': chat_id, 'username': 'dilshod_k'},
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='test-webhook-secret',
        )
        self.assertEqual(done_res.status_code, status.HTTP_200_OK)
        self.assertTrue(done_res.json()['completed'])
        self.assertEqual(done_res.json()['patient_id'], spaced_patient.id)
        spaced_patient.refresh_from_db()
        self.assertEqual(spaced_patient.telegram_chat_id, chat_id)
        self.assertEqual(spaced_patient.preferred_language, 'uz')

    @patch('clinic.telegram.telegram_api_request')
    def test_send_telegram_message_falls_back_to_plain_text_when_markup_rejected(self, api_request):
        from clinic.telegram import TelegramError, send_telegram_message

        api_request.side_effect = [TelegramError('HTTP 400: Bad Request'), {'message_id': 1}]
        result = send_telegram_message(12345, 'Salom!', reply_markup={'inline_keyboard': [[]]})
        self.assertEqual(result['message_id'], 1)
        self.assertEqual(api_request.call_count, 2)
        self.assertNotIn('reply_markup', api_request.call_args_list[1][0][1])


class RevenueStatsApiTests(APITestCase):
    def setUp(self):
        self.patient = Patient.objects.create(
            first_name='Sardor',
            last_name='Aliyev',
            phone='+998901112233',
        )

    def test_weekly_monthly_and_yearly_revenue_stats(self):
        tz = timezone.get_current_timezone()
        local_today = timezone.localdate()
        week_start = local_today - timedelta(days=local_today.weekday())
        week_day_one = timezone.make_aware(datetime.combine(week_start, datetime.min.time()) + timedelta(hours=10), tz)

        # Current week deposit (counts toward weekly, monthly, yearly)
        Payment.objects.create(
            patient=self.patient,
            amount_paid=Decimal('150000.00'),
            payment_method=Payment.PaymentMethod.CASH,
            payment_date=week_day_one,
        )

        # Specific historical month & year (2025-08: week 1 + week 4)
        aug_day_2 = timezone.make_aware(datetime(2025, 8, 2, 11, 0), tz)
        aug_day_28 = timezone.make_aware(datetime(2025, 8, 28, 15, 0), tz)
        Payment.objects.create(
            patient=self.patient,
            amount_paid=Decimal('200000.00'),
            payment_method=Payment.PaymentMethod.CARD,
            payment_date=aug_day_2,
        )
        Payment.objects.create(
            patient=self.patient,
            amount_paid=Decimal('350000.00'),
            payment_method=Payment.PaymentMethod.ONLINE,
            payment_date=aug_day_28,
        )

        # Balance deduction linked to treatment must NOT be double-counted
        appt = Appointment.objects.create(
            patient=self.patient,
            appointment_time=aug_day_2,
            status=Appointment.Status.COMPLETED,
        )
        treatment = Treatment.objects.create(
            appointment=appt,
            procedure_name='Plomba',
            price=Decimal('200000.00'),
            status=Treatment.Status.COMPLETED,
        )
        Payment.objects.create(
            patient=self.patient,
            appointment=appt,
            treatment=treatment,
            amount_paid=Decimal('200000.00'),
            payment_method=Payment.PaymentMethod.CASH,
            payment_date=aug_day_2,
        )

        # 1) Weekly stats
        weekly_res = self.client.get(reverse('revenue-stats'), {'period': 'weekly'})
        self.assertEqual(weekly_res.status_code, status.HTTP_200_OK)
        weekly_data = weekly_res.json()
        self.assertEqual(weekly_data['period'], 'weekly')
        self.assertEqual(len(weekly_data['items']), 7)
        self.assertEqual(weekly_data['items'][0]['label'], 'Dush')
        self.assertEqual(weekly_data['items'][0]['amount'], 150000.0)

        # 2) Monthly stats for 2025-08
        monthly_res = self.client.get(
            reverse('revenue-stats'),
            {'period': 'monthly', 'month': '2025-08'},
        )
        self.assertEqual(monthly_res.status_code, status.HTTP_200_OK)
        monthly_data = monthly_res.json()
        self.assertEqual(monthly_data['period'], 'monthly')
        self.assertEqual(monthly_data['month'], '2025-08')
        self.assertEqual(monthly_data['total_revenue'], 550000.0)
        self.assertEqual(len(monthly_data['items']), 4)
        self.assertEqual(monthly_data['items'][0]['amount'], 200000.0)
        self.assertEqual(monthly_data['items'][3]['amount'], 350000.0)

        # 3) Yearly stats for 2025
        yearly_res = self.client.get(
            reverse('revenue-stats'),
            {'period': 'yearly', 'year': '2025'},
        )
        self.assertEqual(yearly_res.status_code, status.HTTP_200_OK)
        yearly_data = yearly_res.json()
        self.assertEqual(yearly_data['period'], 'yearly')
        self.assertEqual(yearly_data['year'], 2025)
        self.assertEqual(yearly_data['total_revenue'], 550000.0)
        self.assertEqual(len(yearly_data['items']), 12)
        self.assertEqual(yearly_data['items'][7]['label'], 'Avg')
        self.assertEqual(yearly_data['items'][7]['amount'], 550000.0)

    def test_revenue_stats_rejects_invalid_params(self):
        self.assertEqual(
            self.client.get(reverse('revenue-stats'), {'period': 'daily'}).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.get(reverse('revenue-stats'), {'period': 'monthly', 'month': '2026/12'}).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.get(reverse('revenue-stats'), {'period': 'yearly', 'year': 'abc'}).status_code,
            status.HTTP_400_BAD_REQUEST,
        )


@override_settings(
    TELEGRAM_BOT_TOKEN='123456:TEST_BOT_TOKEN',
    TELEGRAM_ADMIN_IDS=frozenset(),
    DENTIST_TELEGRAM_IDS=frozenset(),
)
class PaymentGatewayWebhookTests(APITestCase):
    def setUp(self):
        self.patient = Patient.objects.create(
            first_name='Gateway',
            last_name='Tester',
            phone='+998901239999',
            telegram_chat_id=99001122,
        )

    def _portal_init_data(self):
        data = {
            'auth_date': str(int(time.time())),
            'user': json.dumps({
                'id': 99001122,
                'first_name': 'Gateway',
                'last_name': 'Tester',
            }),
        }
        data_check_string = '\n'.join(
            f'{key}={value}' for key, value in sorted(data.items())
        )
        secret_key = hmac.new(
            b'WebAppData',
            b'123456:TEST_BOT_TOKEN',
            hashlib.sha256,
        ).digest()
        data['hash'] = hmac.new(
            secret_key,
            data_check_string.encode(),
            hashlib.sha256,
        ).hexdigest()
        return urlencode(data)

    @override_settings(
        PAYME_MERCHANT_ID='payme-merch-001',
        PAYME_SECRET_KEY='payme-secret-xyz',
        PAYME_CHECKOUT_URL='https://checkout.paycom.uz',
    )
    def test_payme_live_topup_pending_then_idempotent_webhook(self):
        import base64
        init_data = self._portal_init_data()

        res = self.client.post(
            reverse('portal-topup'),
            {'amount': '150000', 'payment_method': 'PAYME'},
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['mode'], 'live')
        self.assertTrue(res.data['configured'])
        self.assertEqual(res.data['status'], Payment.Status.PENDING)
        self.assertTrue(res.data['payment_url'].startswith('https://checkout.paycom.uz/'))
        self.assertEqual(res.data['patient_balance_due'], '0.00')
        order_id = res.data['order_id']

        self.patient.refresh_from_db()
        self.assertEqual(Decimal(self.patient.balance_due), Decimal('0.00'))

        # Unauthorized Payme webhook request is rejected
        unauth_res = self.client.post(
            reverse('payme-webhook'),
            {'id': 1, 'method': 'CheckPerformTransaction', 'params': {'amount': 15000000, 'account': {'order_id': order_id}}},
            format='json',
        )
        self.assertEqual(unauth_res.data['error']['code'], -32504)

        auth_token = base64.b64encode(b'Paycom:payme-secret-xyz').decode('ascii')
        headers = {'HTTP_AUTHORIZATION': f'Basic {auth_token}'}

        check_res = self.client.post(
            reverse('payme-webhook'),
            {'id': 2, 'method': 'CheckPerformTransaction', 'params': {'amount': 15000000, 'account': {'order_id': order_id}}},
            format='json',
            **headers,
        )
        self.assertTrue(check_res.data['result']['allow'])

        create_res = self.client.post(
            reverse('payme-webhook'),
            {'id': 3, 'method': 'CreateTransaction', 'params': {'id': 'payme-tx-777', 'amount': 15000000, 'account': {'order_id': order_id}}},
            format='json',
            **headers,
        )
        self.assertEqual(create_res.data['result']['state'], 1)

        # Still pending -> balance remains 0
        self.patient.refresh_from_db()
        self.assertEqual(Decimal(self.patient.balance_due), Decimal('0.00'))

        # PerformTransaction confirms once
        perform_res = self.client.post(
            reverse('payme-webhook'),
            {'id': 4, 'method': 'PerformTransaction', 'params': {'id': 'payme-tx-777'}},
            format='json',
            **headers,
        )
        self.assertEqual(perform_res.data['result']['state'], 2)
        self.patient.refresh_from_db()
        self.assertEqual(Decimal(self.patient.balance_due), Decimal('150000.00'))

        # Repeated PerformTransaction is idempotent (balance stays 150,000.00)
        perform_repeat = self.client.post(
            reverse('payme-webhook'),
            {'id': 5, 'method': 'PerformTransaction', 'params': {'id': 'payme-tx-777'}},
            format='json',
            **headers,
        )
        self.assertEqual(perform_repeat.data['result']['state'], 2)
        self.patient.refresh_from_db()
        self.assertEqual(Decimal(self.patient.balance_due), Decimal('150000.00'))

    @override_settings(
        CLICK_SERVICE_ID='12345',
        CLICK_MERCHANT_ID='67890',
        CLICK_SECRET_KEY='click-secret-abc',
    )
    def test_click_live_topup_pending_then_idempotent_webhook(self):
        import hashlib
        init_data = self._portal_init_data()

        res = self.client.post(
            reverse('portal-topup'),
            {'amount': '200000', 'payment_method': 'CLICK'},
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['mode'], 'live')
        self.assertTrue(res.data['configured'])
        self.assertEqual(res.data['status'], Payment.Status.PENDING)
        order_id = res.data['order_id']
        self.assertIn('service_id=12345', res.data['payment_url'])
        self.assertIn(f'transaction_param={order_id}', res.data['payment_url'])
        self.assertEqual(res.data['patient_balance_due'], '0.00')

        # Tampered Click signature fails
        bad_res = self.client.post(
            reverse('click-webhook'),
            {
                'click_trans_id': '9911',
                'service_id': '12345',
                'merchant_trans_id': order_id,
                'amount': '200000.00',
                'action': '0',
                'sign_time': '2026-12-05 05:30:00',
                'sign_string': 'bad-signature',
            },
        )
        self.assertEqual(bad_res.data['error'], -1)

        prepare_sign = hashlib.md5(
            f"991112345click-secret-abc{order_id}200000.0002026-12-05 05:30:00".encode('utf-8')
        ).hexdigest()
        prepare_res = self.client.post(
            reverse('click-webhook'),
            {
                'click_trans_id': '9911',
                'service_id': '12345',
                'click_paydoc_id': '8811',
                'merchant_trans_id': order_id,
                'amount': '200000.00',
                'action': '0',
                'error': '0',
                'sign_time': '2026-12-05 05:30:00',
                'sign_string': prepare_sign,
            },
        )
        self.assertEqual(prepare_res.data['error'], 0)
        prepare_id = prepare_res.data['merchant_prepare_id']

        # Still pending after Prepare
        self.patient.refresh_from_db()
        self.assertEqual(Decimal(self.patient.balance_due), Decimal('0.00'))

        complete_sign = hashlib.md5(
            f"991112345click-secret-abc{order_id}{prepare_id}200000.0012026-12-05 05:31:00".encode('utf-8')
        ).hexdigest()
        complete_payload = {
            'click_trans_id': '9911',
            'service_id': '12345',
            'click_paydoc_id': '8811',
            'merchant_trans_id': order_id,
            'merchant_prepare_id': str(prepare_id),
            'amount': '200000.00',
            'action': '1',
            'error': '0',
            'sign_time': '2026-12-05 05:31:00',
            'sign_string': complete_sign,
        }
        complete_res = self.client.post(reverse('click-webhook'), complete_payload)
        self.assertEqual(complete_res.data['error'], 0)

        self.patient.refresh_from_db()
        self.assertEqual(Decimal(self.patient.balance_due), Decimal('200000.00'))

        # Repeated Complete webhook does not double-credit
        repeat_res = self.client.post(reverse('click-webhook'), complete_payload)
        self.assertEqual(repeat_res.data['error'], 0)
        self.patient.refresh_from_db()
        self.assertEqual(Decimal(self.patient.balance_due), Decimal('200000.00'))


@override_settings(
    TELEGRAM_BOT_TOKEN='123456:TEST_BOT_TOKEN',
    TELEGRAM_ADMIN_IDS=frozenset(),
    DENTIST_TELEGRAM_IDS=frozenset(),
)
class DentalServiceAndDiscountTests(APITestCase):
    def setUp(self):
        self.patient = Patient.objects.create(
            first_name='Catalog',
            last_name='Patient',
            phone='+998901234455',
            telegram_chat_id=77889900,
        )

    def _portal_init_data(self):
        data = {
            'auth_date': str(int(time.time())),
            'user': json.dumps({
                'id': 77889900,
                'first_name': 'Catalog',
                'last_name': 'Patient',
            }),
        }
        data_check_string = '\n'.join(
            f'{key}={value}' for key, value in sorted(data.items())
        )
        secret_key = hmac.new(
            b'WebAppData',
            b'123456:TEST_BOT_TOKEN',
            hashlib.sha256,
        ).digest()
        data['hash'] = hmac.new(
            secret_key,
            data_check_string.encode(),
            hashlib.sha256,
        ).hexdigest()
        return urlencode(data)

    def test_service_catalog_update_and_create_reflects_in_portal_and_booking(self):
        # 1) Initial GET /api/services/ returns the 5 default services
        list_res = self.client.get(reverse('service-list'))
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_res.data), 5)

        plomba = next(item for item in list_res.data if item['key'] == 'filling')
        patch_res = self.client.patch(
            reverse('service-detail', kwargs={'pk': plomba['id']}),
            {'price': '450,000', 'duration_minutes': 60},
            format='json',
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(patch_res.data['price']), Decimal('450000.00'))
        self.assertEqual(patch_res.data['duration_minutes'], 60)

        # 2) Create a new custom service
        create_res = self.client.post(
            reverse('service-list'),
            {'name': 'Breket o‘rnatish', 'duration_minutes': 60, 'price': '2500000'},
            format='json',
        )
        self.assertEqual(create_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Decimal(create_res.data['price']), Decimal('2500000.00'))

        # 3) Portal /api/portal/services/ and /api/portal/me/ reflect updated price
        portal_services_res = self.client.get(reverse('portal-services'))
        self.assertEqual(portal_services_res.status_code, status.HTTP_200_OK)
        self.assertEqual(len(portal_services_res.data), 6)

        init_data = self._portal_init_data()
        me_res = self.client.get(reverse('portal-me'), HTTP_X_TELEGRAM_INIT_DATA=init_data)
        self.assertEqual(me_res.status_code, status.HTTP_200_OK)
        portal_plomba = next(item for item in me_res.data['services'] if item['key'] == 'filling')
        self.assertEqual(Decimal(portal_plomba['price']), Decimal('450000.00'))
        self.assertEqual(portal_plomba['duration_minutes'], 60)

        # 4) Booking updated service in portal uses updated catalog price
        target_date = (timezone.localdate() + timedelta(days=2)).isoformat()
        book_res = self.client.post(
            reverse('portal-book'),
            {
                'date': target_date,
                'time': '10:00',
                'service_key': 'filling',
                'procedure_name': 'Plomba',
            },
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
        )
        self.assertEqual(book_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            Decimal(book_res.data['appointment']['treatments'][0]['price']),
            Decimal('450000.00'),
        )

    def test_treatment_discount_persists_and_pay_treatment_uses_discounted_price(self):
        self.client.post(
            reverse('payment-list'),
            {
                'patient': self.patient.pk,
                'amount_paid': '300000.00',
                'payment_method': Payment.PaymentMethod.CASH,
            },
            format='json',
        )
        appt = Appointment.objects.create(
            patient=self.patient,
            appointment_time=timezone.now() + timedelta(hours=3),
            status=Appointment.Status.PENDING,
        )
        treatment = Treatment.objects.create(
            appointment=appt,
            procedure_name='Plomba',
            price=Decimal('250000.00'),
            status=Treatment.Status.PLANNED,
        )

        discount_res = self.client.patch(
            reverse('treatment-detail', kwargs={'pk': treatment.pk}),
            {
                'original_price': '250000.00',
                'discount_type': 'PERCENT',
                'discount_value': '20.00',
                'price': '200000.00',
            },
            format='json',
        )
        self.assertEqual(discount_res.status_code, status.HTTP_200_OK)
        self.assertEqual(Decimal(discount_res.data['original_price']), Decimal('250000.00'))
        self.assertEqual(discount_res.data['discount_type'], 'PERCENT')
        self.assertEqual(Decimal(discount_res.data['discount_value']), Decimal('20.00'))
        self.assertEqual(Decimal(discount_res.data['price']), Decimal('200000.00'))

        pay_res = self.client.post(
            reverse('payment-pay-treatment'),
            {'treatment_id': treatment.pk},
            format='json',
        )
        self.assertEqual(pay_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Decimal(pay_res.data['amount_paid']), Decimal('200000.00'))
        self.assertEqual(pay_res.data['patient_balance_due'], '100000.00')


@override_settings(
    TELEGRAM_BOT_TOKEN='123456:unit-test-token',
    DENTIST_TELEGRAM_IDS=frozenset({42}),
    TELEGRAM_ADMIN_IDS=frozenset({42}),
)
class MultiTenantIsolationTests(APITestCase):
    def setUp(self):
        from .portal_views import _PATIENT_ID_BY_CHAT_ID
        _PATIENT_ID_BY_CHAT_ID.clear()

        self.clinic_a = Clinic.objects.create(slug='clinic-a', name='Smile A', is_active=True)
        self.clinic_b = Clinic.objects.create(slug='clinic-b', name='Smile B', is_active=True)
        self.inactive_clinic = Clinic.objects.create(slug='closed-clinic', name='Closed', is_active=False)

        ClinicSubscription.objects.create(clinic=self.clinic_a, plan='CLINIC', status='ACTIVE', max_doctors=5)
        ClinicSubscription.objects.create(clinic=self.clinic_b, plan='SOLO', status='ACTIVE', max_doctors=1)

        self.member_a = ClinicMember.objects.create(
            clinic=self.clinic_a,
            telegram_user_id=5001,
            role=ClinicMember.Role.DENTIST,
            full_name='Dr. A',
            is_active=True,
        )
        self.member_b = ClinicMember.objects.create(
            clinic=self.clinic_b,
            telegram_user_id=5002,
            role=ClinicMember.Role.DENTIST,
            full_name='Dr. B',
            is_active=True,
        )

    def make_init_data(self, user_id=777999, first_name='Ali', last_name='Valiyev', username='ali_uz'):
        data = {
            'auth_date': str(int(time.time())),
            'user': json.dumps({
                'id': user_id,
                'first_name': first_name,
                'last_name': last_name,
                'username': username,
            }),
        }
        data_check_string = '\n'.join(f'{key}={value}' for key, value in sorted(data.items()))
        secret_key = hmac.new(b'WebAppData', b'123456:unit-test-token', hashlib.sha256).digest()
        data['hash'] = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
        return urlencode(data)

    def _dentist_headers(self, slug=None, user_id=42):
        headers = {'HTTP_X_TELEGRAM_INIT_DATA': self.make_init_data(user_id=user_id)}
        if slug is not None:
            headers['HTTP_X_CLINIC_SLUG'] = slug
        return headers

    def test_unknown_and_inactive_clinic_slug_returns_404_while_health_is_exempt(self):
        res_unknown = self.client.get(reverse('patient-list'), HTTP_X_CLINIC_SLUG='does-not-exist')
        self.assertEqual(res_unknown.status_code, status.HTTP_404_NOT_FOUND)

        res_inactive = self.client.get(reverse('patient-list'), HTTP_X_CLINIC_SLUG='closed-clinic')
        self.assertEqual(res_inactive.status_code, status.HTTP_404_NOT_FOUND)

        health_res = self.client.get(reverse('health-check'), HTTP_X_CLINIC_SLUG='does-not-exist')
        self.assertEqual(health_res.status_code, status.HTTP_200_OK)
        self.assertEqual(health_res.data['status'], 'ok')

    def test_default_clinic_fallback_without_header(self):
        default_headers = self._dentist_headers(slug=None, user_id=42)
        res = self.client.post(
            reverse('patient-list'),
            {'first_name': 'Default', 'last_name': 'Patient', 'phone': '+998901001100'},
            format='json',
            **default_headers,
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        patient = Patient.objects.get(pk=res.data['id'])
        self.assertEqual(patient.clinic.slug, 'default')

        # Duplicate phone in the same default clinic must fail cleanly with 400
        dup_res = self.client.post(
            reverse('patient-list'),
            {'first_name': 'Dup', 'last_name': 'Patient', 'phone': '+998901001100'},
            format='json',
            **default_headers,
        )
        self.assertEqual(dup_res.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('phone', dup_res.data)

    def test_same_phone_and_telegram_allowed_across_different_clinics(self):
        headers_a = self._dentist_headers(slug='clinic-a', user_id=5001)
        headers_b = self._dentist_headers(slug='clinic-b', user_id=5002)

        res_a = self.client.post(
            reverse('patient-list'),
            {'first_name': 'Aziz', 'last_name': 'A', 'phone': '+998905556677'},
            format='json',
            **headers_a,
        )
        res_b = self.client.post(
            reverse('patient-list'),
            {'first_name': 'Aziz', 'last_name': 'B', 'phone': '+998905556677'},
            format='json',
            **headers_b,
        )
        self.assertEqual(res_a.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res_b.status_code, status.HTTP_201_CREATED)

        # Same telegram_chat_id can exist in both clinics independently
        pa = Patient.objects.get(pk=res_a.data['id'])
        pb = Patient.objects.get(pk=res_b.data['id'])
        pa.telegram_chat_id = 888001
        pa.save(update_fields=['telegram_chat_id'])
        pb.telegram_chat_id = 888001
        pb.save(update_fields=['telegram_chat_id'])

        # List isolation
        list_a = self.client.get(reverse('patient-list'), **headers_a)
        list_b = self.client.get(reverse('patient-list'), **headers_b)
        self.assertEqual([item['id'] for item in list_a.data['results']], [pa.id])
        self.assertEqual([item['id'] for item in list_b.data['results']], [pb.id])

        # Detail IDOR protection
        idor_res = self.client.get(
            reverse('patient-detail', kwargs={'pk': pa.id}),
            **headers_b,
        )
        self.assertEqual(idor_res.status_code, status.HTTP_404_NOT_FOUND)

    def test_cross_clinic_appointment_and_stats_and_profile_and_catalog_isolation(self):
        headers_a = self._dentist_headers(slug='clinic-a', user_id=5001)
        headers_b = self._dentist_headers(slug='clinic-b', user_id=5002)

        pa = Patient.objects.create(clinic=self.clinic_a, first_name='Ali', phone='+998901110001')
        pb = Patient.objects.create(clinic=self.clinic_b, first_name='Vali', phone='+998901110002')

        # Creating appointment in clinic-b using clinic-a patient must fail
        cross_appt = self.client.post(
            reverse('appointment-list'),
            {
                'patient_id': pa.id,
                'appointment_time': (timezone.now() + timedelta(days=1)).isoformat(),
            },
            format='json',
            **headers_b,
        )
        self.assertEqual(cross_appt.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('patient_id', cross_appt.data)

        # Payments & revenue stats isolation
        Payment.objects.create(clinic=self.clinic_a, patient=pa, amount_paid=Decimal('250000.00'))
        Payment.objects.create(clinic=self.clinic_b, patient=pb, amount_paid=Decimal('750000.00'))

        stats_a = self.client.get(reverse('appointment-stats'), **headers_a)
        stats_b = self.client.get(reverse('appointment-stats'), **headers_b)
        self.assertEqual(Decimal(str(stats_a.data['monthly_revenue'])), Decimal('250000.00'))
        self.assertEqual(Decimal(str(stats_b.data['monthly_revenue'])), Decimal('750000.00'))
        self.assertEqual(stats_a.data['all_time']['total_patients'], 1)
        self.assertEqual(stats_b.data['all_time']['total_patients'], 1)

        rev_a = self.client.get(reverse('revenue-stats'), {'period': 'monthly'}, **headers_a)
        rev_b = self.client.get(reverse('revenue-stats'), {'period': 'monthly'}, **headers_b)
        self.assertEqual(rev_a.data['total_revenue'], 250000.0)
        self.assertEqual(rev_b.data['total_revenue'], 750000.0)

        # Clinic profile isolation
        self.client.patch(
            reverse('clinic-profile'),
            {'clinic_name': 'Smile A Updated', 'doctor_name': 'Dr. A'},
            format='json',
            **headers_a,
        )
        profile_b = self.client.get(reverse('clinic-profile'), **headers_b)
        self.assertEqual(profile_b.data['clinic_name'], 'Smile B')

        # DentalService identical key allowed across clinics
        svc_a = self.client.post(
            reverse('service-list'),
            {'key': 'whitening', 'name': 'Oqartirish A', 'duration_minutes': 45, 'price': '500000'},
            format='json',
            **headers_a,
        )
        svc_b = self.client.post(
            reverse('service-list'),
            {'key': 'whitening', 'name': 'Oqartirish B', 'duration_minutes': 60, 'price': '800000'},
            format='json',
            **headers_b,
        )
        self.assertEqual(svc_a.status_code, status.HTTP_201_CREATED)
        self.assertEqual(svc_b.status_code, status.HTTP_201_CREATED)

        # Chat cross-clinic protection
        ChatMessage.objects.create(
            clinic=self.clinic_a,
            patient=pa,
            sender_role=ChatMessage.SenderRole.PATIENT,
            text='Salom A',
        )
        threads_b = self.client.get(reverse('dentist-chat-threads'), **headers_b)
        self.assertEqual(threads_b.data['total_unread'], 0)
        self.assertEqual(threads_b.data['threads'], [])

        cross_chat_get = self.client.get(
            reverse('dentist-chat-messages'),
            {'patient_id': pa.id},
            **headers_b,
        )
        self.assertEqual(cross_chat_get.status_code, status.HTTP_404_NOT_FOUND)

        cross_chat_post = self.client.post(
            reverse('dentist-chat-messages'),
            {'patient_id': pa.id, 'text': 'Leak'},
            format='json',
            **headers_b,
        )
        self.assertEqual(cross_chat_post.status_code, status.HTTP_404_NOT_FOUND)

    def test_portal_and_chat_cache_isolation_for_same_telegram_user(self):
        init_data = self.make_init_data(user_id=990011)

        me_a = self.client.get(
            reverse('portal-me'),
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
            HTTP_X_CLINIC_SLUG='clinic-a',
        )
        me_b = self.client.get(
            reverse('portal-me'),
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
            HTTP_X_CLINIC_SLUG='clinic-b',
        )
        self.assertEqual(me_a.status_code, status.HTTP_200_OK)
        self.assertEqual(me_b.status_code, status.HTTP_200_OK)
        self.assertNotEqual(me_a.data['patient']['id'], me_b.data['patient']['id'])

        # Send message in clinic-a chat
        post_a = self.client.post(
            reverse('portal-chat-messages'),
            {'text': 'Only for clinic A'},
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
            HTTP_X_CLINIC_SLUG='clinic-a',
        )
        self.assertEqual(post_a.status_code, status.HTTP_201_CREATED)

        # Verify clinic-b chat is completely empty for the SAME Telegram user
        get_b = self.client.get(
            reverse('portal-chat-messages'),
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
            HTTP_X_CLINIC_SLUG='clinic-b',
        )
        self.assertEqual(get_b.status_code, status.HTTP_200_OK)
        self.assertEqual(get_b.data['messages'], [])

        # Book slot in clinic-a; slot must remain available in clinic-b
        target_date = (timezone.localdate() + timedelta(days=3)).isoformat()
        book_a = self.client.post(
            reverse('portal-book'),
            {'date': target_date, 'time': '11:00', 'service_key': 'checkup'},
            format='json',
            HTTP_X_TELEGRAM_INIT_DATA=init_data,
            HTTP_X_CLINIC_SLUG='clinic-a',
        )
        self.assertEqual(book_a.status_code, status.HTTP_201_CREATED)

        slots_b = self.client.get(
            reverse('portal-available-slots'),
            {'date': target_date, 'duration': '30'},
            HTTP_X_CLINIC_SLUG='clinic-b',
        )
        slot_11_b = next(s for s in slots_b.data['slots'] if s['time'] == '11:00')
        self.assertTrue(slot_11_b['available'])

    @override_settings(DEBUG=False)
    def test_clinic_member_permission_isolation_in_production_mode(self):
        dentist_a_init = self.make_init_data(user_id=5001)
        res_a = self.client.get(
            reverse('patient-list'),
            HTTP_X_TELEGRAM_INIT_DATA=dentist_a_init,
            HTTP_X_CLINIC_SLUG='clinic-a',
        )
        self.assertEqual(res_a.status_code, status.HTTP_200_OK)

        res_b = self.client.get(
            reverse('patient-list'),
            HTTP_X_TELEGRAM_INIT_DATA=dentist_a_init,
            HTTP_X_CLINIC_SLUG='clinic-b',
        )
        self.assertEqual(res_b.status_code, status.HTTP_403_FORBIDDEN)

        # Portal role also reflects clinic membership accurately
        role_a = self.client.get(
            reverse('portal-role'),
            HTTP_X_TELEGRAM_INIT_DATA=dentist_a_init,
            HTTP_X_CLINIC_SLUG='clinic-a',
        )
        role_b = self.client.get(
            reverse('portal-role'),
            HTTP_X_TELEGRAM_INIT_DATA=dentist_a_init,
            HTTP_X_CLINIC_SLUG='clinic-b',
        )
        self.assertEqual(role_a.data['role'], 'dentist')
        self.assertEqual(role_b.data['role'], 'patient')


@override_settings(
    TELEGRAM_BOT_TOKEN='123456:unit-test-token',
    DENTIST_TELEGRAM_IDS=frozenset({42}),
    TELEGRAM_ADMIN_IDS=frozenset({42}),
)
class MultiDoctorAndRoleTests(APITestCase):
    def setUp(self):
        from .portal_views import _PATIENT_ID_BY_CHAT_ID
        _PATIENT_ID_BY_CHAT_ID.clear()

        self.clinic = Clinic.objects.create(slug='smile-hub', name='Smile Hub', is_active=True)
        self.other_clinic = Clinic.objects.create(slug='other-hub', name='Other Hub', is_active=True)
        self.sub = ClinicSubscription.objects.create(
            clinic=self.clinic,
            plan=ClinicSubscription.Plan.CLINIC,
            status=ClinicSubscription.Status.ACTIVE,
            max_doctors=3,
        )

        self.admin_member = ClinicMember.objects.create(
            clinic=self.clinic,
            telegram_user_id=6001,
            role=ClinicMember.Role.CLINIC_ADMIN,
            full_name='Dr. Admin',
            specialty='Implantolog',
            commission_percent=Decimal('25.00'),
            work_start_time='09:00',
            work_end_time='13:00',
            break_start_time='',
            break_end_time='',
            working_days=[0, 1, 2, 3, 4, 5, 6],
        )
        self.dentist_member = ClinicMember.objects.create(
            clinic=self.clinic,
            telegram_user_id=6002,
            role=ClinicMember.Role.DENTIST,
            full_name='Dr. Sherzod',
            specialty='Terapevt',
            commission_percent=Decimal('30.00'),
            work_start_time='09:00',
            work_end_time='18:00',
            break_start_time='',
            break_end_time='',
            working_days=[0, 1, 2, 3, 4, 5, 6],
        )
        self.receptionist_member = ClinicMember.objects.create(
            clinic=self.clinic,
            telegram_user_id=6003,
            role=ClinicMember.Role.RECEPTIONIST,
            full_name='Malika Reception',
            specialty='Registratura',
        )
        self.other_doctor = ClinicMember.objects.create(
            clinic=self.other_clinic,
            telegram_user_id=7001,
            role=ClinicMember.Role.DENTIST,
            full_name='Dr. Other',
        )

    def make_init_data(self, user_id, first_name='User', last_name='', username=''):
        data = {
            'auth_date': str(int(time.time())),
            'user': json.dumps({
                'id': user_id,
                'first_name': first_name,
                'last_name': last_name,
                'username': username,
            }),
        }
        data_check_string = '\n'.join(f'{k}={v}' for k, v in sorted(data.items()))
        secret_key = hmac.new(b'WebAppData', b'123456:unit-test-token', hashlib.sha256).digest()
        data['hash'] = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
        return urlencode(data)

    def _headers(self, user_id, slug='smile-hub'):
        return {
            'HTTP_X_CLINIC_SLUG': slug,
            'HTTP_X_TELEGRAM_INIT_DATA': self.make_init_data(user_id),
        }

    def test_staff_crud_permissions_and_max_doctors_quota(self):
        admin_h = self._headers(6001)
        dentist_h = self._headers(6002)
        recep_h = self._headers(6003)

        # Dentist & Receptionist can read, cannot write
        self.assertEqual(self.client.get(reverse('member-list'), **dentist_h).status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(reverse('member-list'), **recep_h).status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.client.post(reverse('member-list'), {'full_name': 'Blocked', 'role': 'DENTIST'}, format='json', **dentist_h).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post(reverse('member-list'), {'full_name': 'Blocked', 'role': 'DENTIST'}, format='json', **recep_h).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # Admin adds 3rd active doctor (fills max_doctors=3)
        res_ok = self.client.post(
            reverse('member-list'),
            {'full_name': 'Dr. Laylo', 'role': 'DENTIST', 'specialty': 'Ortodont', 'commission_percent': '20'},
            format='json',
            **admin_h,
        )
        self.assertEqual(res_ok.status_code, status.HTTP_201_CREATED)

        # 4th active doctor rejected by subscription quota
        res_limit = self.client.post(
            reverse('member-list'),
            {'full_name': 'Dr. Extra', 'role': 'DENTIST'},
            format='json',
            **admin_h,
        )
        self.assertEqual(res_limit.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('role', res_limit.data)

        # Adding a receptionist does NOT consume doctor quota
        res_recep = self.client.post(
            reverse('member-list'),
            {'full_name': 'Second Recep', 'role': 'RECEPTIONIST'},
            format='json',
            **admin_h,
        )
        self.assertEqual(res_recep.status_code, status.HTTP_201_CREATED)

        # Delete works for admin
        self.assertEqual(
            self.client.delete(reverse('member-detail', kwargs={'pk': res_recep.data['id']}), **admin_h).status_code,
            status.HTTP_204_NO_CONTENT,
        )

    def test_portal_role_exposes_staff_role_and_member(self):
        r_admin = self.client.get(reverse('portal-role'), **self._headers(6001))
        r_dentist = self.client.get(reverse('portal-role'), **self._headers(6002))
        r_recep = self.client.get(reverse('portal-role'), **self._headers(6003))
        self.assertEqual(r_admin.data['staff_role'], 'CLINIC_ADMIN')
        self.assertEqual(r_admin.data['member']['id'], self.admin_member.id)
        self.assertEqual(r_dentist.data['staff_role'], 'DENTIST')
        self.assertEqual(r_recep.data['staff_role'], 'RECEPTIONIST')

    def test_doctor_specific_slots_and_concurrent_bookings(self):
        target_date = (timezone.localdate() + timedelta(days=2)).isoformat()

        slots_admin = self.client.get(
            reverse('portal-available-slots'),
            {'date': target_date, 'duration': '30', 'doctor_id': self.admin_member.id},
            HTTP_X_CLINIC_SLUG='smile-hub',
        )
        slots_dentist = self.client.get(
            reverse('portal-available-slots'),
            {'date': target_date, 'duration': '30', 'doctor_id': self.dentist_member.id},
            HTTP_X_CLINIC_SLUG='smile-hub',
        )
        self.assertEqual(slots_admin.data['work_hours'], '09:00-13:00')
        self.assertEqual(slots_dentist.data['work_hours'], '09:00-18:00')

        p1_h = self._headers(88001)
        p2_h = self._headers(88002)

        # Two patients CAN book different doctors at the exact same timestamp (10:00)
        b1 = self.client.post(
            reverse('portal-book'),
            {'date': target_date, 'time': '10:00', 'service_key': 'checkup', 'doctor_id': self.admin_member.id},
            format='json',
            **p1_h,
        )
        b2 = self.client.post(
            reverse('portal-book'),
            {'date': target_date, 'time': '10:00', 'service_key': 'checkup', 'doctor_id': self.dentist_member.id},
            format='json',
            **p2_h,
        )
        self.assertEqual(b1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(b2.status_code, status.HTTP_201_CREATED)

        # Double-booking the SAME doctor at 10:00 must return 409
        b_dup = self.client.post(
            reverse('portal-book'),
            {'date': target_date, 'time': '10:00', 'service_key': 'checkup', 'doctor_id': self.admin_member.id},
            format='json',
            **p2_h,
        )
        self.assertEqual(b_dup.status_code, status.HTTP_409_CONFLICT)

        # Cross-clinic doctor_id rejected
        b_cross = self.client.post(
            reverse('portal-book'),
            {'date': target_date, 'time': '11:00', 'service_key': 'checkup', 'doctor_id': self.other_doctor.id},
            format='json',
            **p1_h,
        )
        self.assertEqual(b_cross.status_code, status.HTTP_400_BAD_REQUEST)

    def test_role_scoped_appointments_and_monthly_commissions(self):
        patient = Patient.objects.create(clinic=self.clinic, first_name='Kamol', phone='+998901231234')
        appt_time = timezone.now() + timedelta(hours=2)

        appt_admin = Appointment.objects.create(clinic=self.clinic, patient=patient, doctor=self.admin_member, appointment_time=appt_time)
        appt_dentist = Appointment.objects.create(clinic=self.clinic, patient=patient, doctor=self.dentist_member, appointment_time=appt_time + timedelta(hours=1))
        appt_unassigned = Appointment.objects.create(clinic=self.clinic, patient=patient, doctor=None, appointment_time=appt_time + timedelta(hours=2))

        # Dentist sees own + unassigned (NOT admin's)
        d_list = self.client.get(reverse('appointment-list'), **self._headers(6002))
        d_ids = {item['id'] for item in d_list.data['results']}
        self.assertEqual(d_ids, {appt_dentist.id, appt_unassigned.id})

        # Receptionist sees all and can filter by ?doctor=
        r_all = self.client.get(reverse('appointment-list'), **self._headers(6003))
        self.assertEqual({item['id'] for item in r_all.data['results']}, {appt_admin.id, appt_dentist.id, appt_unassigned.id})

        r_filtered = self.client.get(reverse('appointment-list'), {'doctor': self.admin_member.id}, **self._headers(6003))
        self.assertEqual([item['id'] for item in r_filtered.data['results']], [appt_admin.id])

        # Cross-clinic doctor rejected on appointment creation
        bad_appt = self.client.post(
            reverse('appointment-list'),
            {'patient_id': patient.id, 'doctor_id': self.other_doctor.id, 'appointment_time': (timezone.now() + timedelta(days=1)).isoformat()},
            format='json',
            **self._headers(6001),
        )
        self.assertEqual(bad_appt.status_code, status.HTTP_400_BAD_REQUEST)

        # Commissions calculation
        now = timezone.now()
        Treatment.objects.create(
            clinic=self.clinic, doctor=self.admin_member, appointment=appt_admin,
            procedure_name='Implant', price=Decimal('1000000.00'), status=Treatment.Status.COMPLETED, performed_at=now,
        )
        Treatment.objects.create(
            clinic=self.clinic, doctor=self.dentist_member, appointment=appt_dentist,
            procedure_name='Plomba', price=Decimal('500000.00'), status=Treatment.Status.COMPLETED, performed_at=now,
        )
        comm_res = self.client.get(reverse('member-commissions'), **self._headers(6001))
        self.assertEqual(comm_res.status_code, status.HTTP_200_OK)
        self.assertEqual(comm_res.data['total_revenue'], 1500000.0)
        self.assertEqual(comm_res.data['total_commission'], 400000.0)  # 250k + 150k

        # Non-admin denied commissions endpoint
        self.assertEqual(
            self.client.get(reverse('member-commissions'), **self._headers(6002)).status_code,
            status.HTTP_403_FORBIDDEN,
        )


@override_settings(
    TELEGRAM_BOT_TOKEN='999999:shared-bot-token',
    TELEGRAM_BOT_USERNAME='SharedDentalBot',
    TELEGRAM_WEBHOOK_SECRET='shared-secret-token',
    TELEGRAM_WEBAPP_URL='https://dental-crm-delta.vercel.app',
)
class MultiBotAndGatewayTests(APITestCase):
    def setUp(self):
        from .portal_views import _PATIENT_ID_BY_CHAT_ID
        _PATIENT_ID_BY_CHAT_ID.clear()

        self.clinic_a = Clinic.objects.create(
            slug='clinic-alpha',
            name='Alpha Dent',
            is_active=True,
            telegram_bot_username='@AlphaDentBot',
            telegram_bot_token='111111:alpha-custom-token',
            telegram_webhook_secret='alpha-webhook-secret',
            payme_merchant_id='alpha-payme-mid',
            payme_secret_key='alpha-payme-secret',
            click_service_id='1001',
            click_secret_key='alpha-click-secret',
        )
        self.clinic_b = Clinic.objects.create(
            slug='clinic-beta',
            name='Beta Dent',
            is_active=True,
            telegram_bot_username='BetaDentBot',
            telegram_bot_token='222222:beta-custom-token',
            telegram_webhook_secret='beta-webhook-secret',
            payme_merchant_id='beta-payme-mid',
            payme_secret_key='beta-payme-secret',
            click_service_id='2002',
            click_secret_key='beta-click-secret',
        )
        self.admin_a = ClinicMember.objects.create(
            clinic=self.clinic_a,
            telegram_user_id=9101,
            role=ClinicMember.Role.CLINIC_ADMIN,
            full_name='Admin Alpha',
        )
        self.dentist_a = ClinicMember.objects.create(
            clinic=self.clinic_a,
            telegram_user_id=9102,
            role=ClinicMember.Role.DENTIST,
            full_name='Dentist Alpha',
        )

    def make_init_data(self, user_id, bot_token):
        data = {
            'auth_date': str(int(time.time())),
            'user': json.dumps({'id': user_id, 'first_name': 'Test', 'last_name': 'User'}),
        }
        data_check_string = '\n'.join(f'{k}={v}' for k, v in sorted(data.items()))
        secret_key = hmac.new(b'WebAppData', bot_token.encode(), hashlib.sha256).digest()
        data['hash'] = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
        return urlencode(data)

    def test_secrets_are_encrypted_at_rest_and_never_exposed_in_integrations_api(self):
        self.clinic_a.refresh_from_db()
        self.assertTrue(self.clinic_a.telegram_bot_token.startswith('enc:v1:'))
        self.assertTrue(self.clinic_a.payme_secret_key.startswith('enc:v1:'))
        self.assertTrue(self.clinic_a.click_secret_key.startswith('enc:v1:'))
        self.assertEqual(self.clinic_a.telegram_bot_username, 'AlphaDentBot')
        self.assertEqual(self.clinic_a.get_custom_telegram_bot_token(), '111111:alpha-custom-token')

        admin_h = {
            'HTTP_X_CLINIC_SLUG': 'clinic-alpha',
            'HTTP_X_TELEGRAM_INIT_DATA': self.make_init_data(9101, '111111:alpha-custom-token'),
        }
        get_res = self.client.get(reverse('clinic-integrations'), **admin_h)
        self.assertEqual(get_res.status_code, status.HTTP_200_OK)
        self.assertTrue(get_res.data['has_telegram_bot_token'])
        self.assertTrue(get_res.data['payme_configured'])
        self.assertTrue(get_res.data['click_configured'])
        self.assertIn('start=clinic_clinic-alpha', get_res.data['shared_bot_link'])
        raw_json = json.dumps(get_res.data)
        self.assertNotIn('alpha-custom-token', raw_json)
        self.assertNotIn('alpha-payme-secret', raw_json)
        self.assertNotIn('alpha-click-secret', raw_json)

        # Dentist denied integrations endpoint
        dentist_h = {
            'HTTP_X_CLINIC_SLUG': 'clinic-alpha',
            'HTTP_X_TELEGRAM_INIT_DATA': self.make_init_data(9102, '111111:alpha-custom-token'),
        }
        self.assertEqual(self.client.get(reverse('clinic-integrations'), **dentist_h).status_code, status.HTTP_403_FORBIDDEN)

        # Blank secret in PATCH keeps existing secret intact
        patch_res = self.client.patch(
            reverse('clinic-integrations'),
            {'telegram_bot_token': '', 'payme_merchant_id': 'alpha-payme-mid-2'},
            format='json',
            **admin_h,
        )
        self.assertEqual(patch_res.status_code, status.HTTP_200_OK)
        self.clinic_a.refresh_from_db()
        self.assertEqual(self.clinic_a.payme_merchant_id, 'alpha-payme-mid-2')
        self.assertEqual(self.clinic_a.get_custom_telegram_bot_token(), '111111:alpha-custom-token')

    @patch('clinic.telegram_views.send_telegram_message')
    def test_shared_bot_clinic_slug_start_routes_patient_to_clinic(self, mock_send):
        payload = {
            'message': {
                'chat': {'id': 55501, 'type': 'private'},
                'from': {'id': 55501, 'first_name': 'Sardor', 'username': 'sardor_tg'},
                'text': '/start clinic_clinic-alpha',
            }
        }
        res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps(payload),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='shared-secret-token',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.json()['clinic'], 'clinic-alpha')
        self.assertTrue(Patient.objects.filter(clinic=self.clinic_a, telegram_chat_id=55501).exists())
        mock_send.assert_called_once()
        # Shared bot does NOT override bot_token
        self.assertNotIn('bot_token', mock_send.call_args.kwargs)

    @patch('clinic.telegram_views.send_telegram_message')
    def test_white_label_webhook_secret_and_bot_token_isolation(self, mock_send):
        url = reverse('telegram-webhook-clinic', kwargs={'clinic_slug': 'clinic-alpha'})
        payload = {
            'message': {
                'chat': {'id': 55502, 'type': 'private'},
                'from': {'id': 55502, 'first_name': 'Madina'},
                'text': '/start',
            }
        }
        # Wrong secret rejected
        bad_res = self.client.post(
            url,
            data=json.dumps(payload),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='beta-webhook-secret',
        )
        self.assertEqual(bad_res.status_code, status.HTTP_403_FORBIDDEN)

        # Correct secret uses clinic A's custom bot token
        ok_res = self.client.post(
            url,
            data=json.dumps(payload),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='alpha-webhook-secret',
        )
        self.assertEqual(ok_res.status_code, status.HTTP_200_OK)
        self.assertTrue(Patient.objects.filter(clinic=self.clinic_a, telegram_chat_id=55502).exists())
        mock_send.assert_called_once()
        self.assertEqual(mock_send.call_args.kwargs.get('bot_token'), '111111:alpha-custom-token')

        # initData signed with Clinic A bot is rejected on Clinic B
        alpha_init = self.make_init_data(55502, '111111:alpha-custom-token')
        self.assertEqual(
            self.client.get(reverse('portal-me'), HTTP_X_CLINIC_SLUG='clinic-alpha', HTTP_X_TELEGRAM_INIT_DATA=alpha_init).status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.get(reverse('portal-me'), HTTP_X_CLINIC_SLUG='clinic-beta', HTTP_X_TELEGRAM_INIT_DATA=alpha_init).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_per_clinic_payme_and_click_webhook_isolation(self):
        import base64
        pa = Patient.objects.create(clinic=self.clinic_a, first_name='A', phone='+998901000011')
        pb = Patient.objects.create(clinic=self.clinic_b, first_name='B', phone='+998901000022')
        pay_a = Payment.objects.create(
            clinic=self.clinic_a,
            patient=pa,
            amount_paid=Decimal('100000.00'),
            payment_method=Payment.PaymentMethod.PAYME,
            status=Payment.Status.PENDING,
            order_id='ALPHA-ORD-1',
        )
        pay_b = Payment.objects.create(
            clinic=self.clinic_b,
            patient=pb,
            amount_paid=Decimal('200000.00'),
            payment_method=Payment.PaymentMethod.CLICK,
            status=Payment.Status.PENDING,
            order_id='BETA-ORD-1',
        )

        # Payme Alpha webhook rejects Beta secret, accepts Alpha secret, cannot see Beta order
        alpha_auth = 'Basic ' + base64.b64encode(b'Paycom:alpha-payme-secret').decode()
        beta_auth = 'Basic ' + base64.b64encode(b'Paycom:beta-payme-secret').decode()
        payme_url_a = reverse('payme-webhook-clinic', kwargs={'clinic_slug': 'clinic-alpha'})

        wrong_auth = self.client.post(
            payme_url_a,
            {'id': 1, 'method': 'CheckPerformTransaction', 'params': {'amount': 10000000, 'account': {'order_id': 'ALPHA-ORD-1'}}},
            format='json',
            HTTP_AUTHORIZATION=beta_auth,
        )
        self.assertEqual(wrong_auth.data['error']['code'], -32504)

        ok_check = self.client.post(
            payme_url_a,
            {'id': 2, 'method': 'CheckPerformTransaction', 'params': {'amount': 10000000, 'account': {'order_id': 'ALPHA-ORD-1'}}},
            format='json',
            HTTP_AUTHORIZATION=alpha_auth,
        )
        self.assertTrue(ok_check.data['result']['allow'])

        cross_check = self.client.post(
            payme_url_a,
            {'id': 3, 'method': 'CheckPerformTransaction', 'params': {'amount': 20000000, 'account': {'order_id': 'BETA-ORD-1'}}},
            format='json',
            HTTP_AUTHORIZATION=alpha_auth,
        )
        self.assertEqual(cross_check.data['error']['code'], -31050)

        # Click Beta webhook verifies Beta service_id & MD5 signature and prepares Beta payment
        click_url_b = reverse('click-webhook-clinic', kwargs={'clinic_slug': 'clinic-beta'})
        sign_time = '2026-12-30 12:00:00'
        sign_prepare = hashlib.md5(f'90012002beta-click-secretBETA-ORD-1200000.000{sign_time}'.encode()).hexdigest()
        prep_res = self.client.post(
            click_url_b,
            {
                'click_trans_id': '9001',
                'service_id': '2002',
                'merchant_trans_id': 'BETA-ORD-1',
                'amount': '200000.00',
                'action': '0',
                'sign_time': sign_time,
                'sign_string': sign_prepare,
            },
            format='json',
        )
        self.assertEqual(prep_res.data['error'], 0)
        self.assertEqual(prep_res.data['merchant_prepare_id'], pay_b.id)

        # Alpha service_id rejected on Beta webhook
        bad_click = self.client.post(
            click_url_b,
            {
                'click_trans_id': '9002',
                'service_id': '1001',
                'merchant_trans_id': 'ALPHA-ORD-1',
                'amount': '100000.00',
                'action': '0',
                'sign_time': sign_time,
                'sign_string': hashlib.md5(f'90021001alpha-click-secretALPHA-ORD-1100000.000{sign_time}'.encode()).hexdigest(),
            },
            format='json',
        )
        self.assertEqual(bad_click.data['error'], -1)
        pay_a.refresh_from_db()
        self.assertEqual(pay_a.status, Payment.Status.PENDING)


@override_settings(
    DEBUG=False,
    TELEGRAM_BOT_TOKEN='999999:platform-bot-token',
    TELEGRAM_BOT_USERNAME='SharedDentBot',
    PLATFORM_PAYME_MERCHANT_ID='',
    PLATFORM_PAYME_SECRET_KEY='',
    PLATFORM_PAYME_TEST_KEY='',
    PLATFORM_CLICK_SERVICE_ID='',
    PLATFORM_CLICK_SECRET_KEY='',
    PAYME_MERCHANT_ID='',
    PAYME_SECRET_KEY='',
    PAYME_TEST_KEY='',
    CLICK_SERVICE_ID='',
    CLICK_SECRET_KEY='',
)
class SubscriptionBillingTests(APITestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(slug='smile-saas', name='Smile SaaS')
        self.subscription = ClinicSubscription.objects.create(
            clinic=self.clinic,
            plan=ClinicSubscription.Plan.SOLO,
            status=ClinicSubscription.Status.ACTIVE,
            max_doctors=1,
            current_period_start=timezone.now() - timedelta(days=5),
            current_period_end=timezone.now() + timedelta(days=5),
        )
        self.admin = ClinicMember.objects.create(
            clinic=self.clinic,
            telegram_user_id=7101,
            role=ClinicMember.Role.CLINIC_ADMIN,
            full_name='Admin Smile',
        )
        self.dentist = ClinicMember.objects.create(
            clinic=self.clinic,
            telegram_user_id=7102,
            role=ClinicMember.Role.DENTIST,
            full_name='Dentist Smile',
        )

    def make_init_data(self, user_id, bot_token='999999:platform-bot-token'):
        data = {
            'auth_date': str(int(time.time())),
            'user': json.dumps({'id': user_id, 'first_name': 'Test', 'last_name': 'User'}),
        }
        data_check_string = '\n'.join(f'{k}={v}' for k, v in sorted(data.items()))
        secret_key = hmac.new(b'WebAppData', bot_token.encode(), hashlib.sha256).digest()
        data['hash'] = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
        return urlencode(data)

    def _headers(self, user_id=7101, slug='smile-saas'):
        return {
            'HTTP_X_CLINIC_SLUG': slug,
            'HTTP_X_TELEGRAM_INIT_DATA': self.make_init_data(user_id),
        }

    def test_clinic_register_creates_trial_admin_and_defaults(self):
        res = self.client.post(
            reverse('clinic-register'),
            {
                'name': 'Navoiy Dental',
                'slug': 'navoiy-dental',
                'phone': '+998901234567',
                'admin_name': 'Dr. Karim',
                'admin_telegram_user_id': 8801,
            },
            format='json',
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data['clinic']['slug'], 'navoiy-dental')
        self.assertEqual(res.data['subscription']['plan'], ClinicSubscription.Plan.TRIAL)
        self.assertEqual(res.data['subscription']['max_doctors'], SUBSCRIPTION_PLANS['TRIAL']['max_doctors'])
        self.assertTrue(res.data['subscription']['is_active_now'])
        self.assertIn('start=clinic_navoiy-dental', res.data['shared_bot_link'])

        new_clinic = Clinic.objects.get(slug='navoiy-dental')
        self.assertTrue(
            ClinicMember.objects.filter(
                clinic=new_clinic,
                telegram_user_id=8801,
                role=ClinicMember.Role.CLINIC_ADMIN,
            ).exists()
        )
        self.assertTrue(DentalService.objects.filter(clinic=new_clinic).exists())
        self.assertTrue(PromoBanner.objects.filter(clinic=new_clinic).exists())

        # Duplicate explicit slug returns 409
        dup = self.client.post(
            reverse('clinic-register'),
            {'name': 'Navoiy 2', 'slug': 'navoiy-dental'},
            format='json',
        )
        self.assertEqual(dup.status_code, status.HTTP_409_CONFLICT)

    def test_expired_subscription_allows_read_and_exempt_routes_blocks_writes(self):
        self.subscription.current_period_end = timezone.now() - timedelta(days=2)
        self.subscription.save(update_fields=['current_period_end'])

        admin_h = self._headers(7101)

        # GET /api/patients/ stays open
        self.assertEqual(self.client.get(reverse('patient-list'), **admin_h).status_code, status.HTTP_200_OK)

        # Exempt routes stay open
        self.assertEqual(self.client.get(reverse('health-check')).status_code, status.HTTP_200_OK)
        role_res = self.client.get(reverse('portal-role'), **admin_h)
        self.assertEqual(role_res.status_code, status.HTTP_200_OK)
        self.assertFalse(role_res.data['subscription']['is_active_now'])
        self.assertEqual(self.client.get(reverse('clinic-subscription'), **admin_h).status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.client.patch(
                reverse('clinic-integrations'),
                {'telegram_bot_username': 'NewSmileBot'},
                format='json',
                **admin_h,
            ).status_code,
            status.HTTP_200_OK,
        )

        # Writes are blocked with 402
        create_res = self.client.post(
            reverse('patient-list'),
            {'first_name': 'Blocked', 'phone': '+998901112233'},
            format='json',
            **admin_h,
        )
        self.assertEqual(create_res.status_code, status.HTTP_402_PAYMENT_REQUIRED)
        self.assertEqual(create_res.data['code'], 'subscription_expired')

        # Suspended subscription also blocks writes
        self.subscription.current_period_end = timezone.now() + timedelta(days=10)
        self.subscription.status = ClinicSubscription.Status.SUSPENDED
        self.subscription.save(update_fields=['current_period_end', 'status'])
        susp_res = self.client.post(
            reverse('patient-list'),
            {'first_name': 'Suspended', 'phone': '+998901112244'},
            format='json',
            **admin_h,
        )
        self.assertEqual(susp_res.status_code, status.HTTP_402_PAYMENT_REQUIRED)

        # Demo checkout reactivates subscription and unblocks writes
        co_res = self.client.post(
            reverse('clinic-subscription-checkout'),
            {'plan': 'CLINIC', 'payment_method': 'PAYME'},
            format='json',
            **admin_h,
        )
        self.assertEqual(co_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(co_res.data['mode'], 'demo')
        self.assertEqual(co_res.data['status'], SubscriptionInvoice.Status.PAID)
        self.assertTrue(co_res.data['subscription']['is_active_now'])
        self.assertEqual(co_res.data['subscription']['plan'], 'CLINIC')
        self.assertEqual(co_res.data['subscription']['max_doctors'], 5)

        unblocked = self.client.post(
            reverse('patient-list'),
            {'first_name': 'Allowed', 'phone': '+998901112255'},
            format='json',
            **admin_h,
        )
        self.assertEqual(unblocked.status_code, status.HTTP_201_CREATED)

    def test_subscription_checkout_permissions_and_validation(self):
        dentist_h = self._headers(7102)
        admin_h = self._headers(7101)

        # Dentist can GET subscription but cannot checkout
        self.assertEqual(self.client.get(reverse('clinic-subscription'), **dentist_h).status_code, status.HTTP_200_OK)
        self.assertEqual(
            self.client.post(
                reverse('clinic-subscription-checkout'),
                {'plan': 'PRO', 'payment_method': 'PAYME'},
                format='json',
                **dentist_h,
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        # TRIAL is not purchasable
        bad_plan = self.client.post(
            reverse('clinic-subscription-checkout'),
            {'plan': 'TRIAL', 'payment_method': 'PAYME'},
            format='json',
            **admin_h,
        )
        self.assertEqual(bad_plan.status_code, status.HTTP_400_BAD_REQUEST)

    @override_settings(
        PLATFORM_PAYME_MERCHANT_ID='plat-payme-mid',
        PLATFORM_PAYME_SECRET_KEY='plat-payme-secret',
    )
    def test_live_billing_payme_webhook_extends_subscription_idempotently(self):
        import base64

        admin_h = self._headers(7101)
        prev_end = self.subscription.current_period_end

        co_res = self.client.post(
            reverse('clinic-subscription-checkout'),
            {'plan': 'PRO', 'payment_method': 'PAYME'},
            format='json',
            **admin_h,
        )
        self.assertEqual(co_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(co_res.data['mode'], 'live')
        self.assertEqual(co_res.data['status'], SubscriptionInvoice.Status.PENDING)
        self.assertTrue(co_res.data['payment_url'].startswith('https://checkout.paycom.uz/'))
        order_id = co_res.data['order_id']
        expected_tiyin = int(SUBSCRIPTION_PLANS['PRO']['price_uzs'] * Decimal('100'))

        url = reverse('billing-payme-webhook')
        bad_auth = 'Basic ' + base64.b64encode(b'Paycom:wrong').decode()
        good_auth = 'Basic ' + base64.b64encode(b'Paycom:plat-payme-secret').decode()

        unauth_res = self.client.post(
            url,
            {'id': 1, 'method': 'CheckPerformTransaction', 'params': {'amount': expected_tiyin, 'account': {'order_id': order_id}}},
            format='json',
            HTTP_AUTHORIZATION=bad_auth,
        )
        self.assertEqual(unauth_res.data['error']['code'], -32504)

        chk_res = self.client.post(
            url,
            {'id': 2, 'method': 'CheckPerformTransaction', 'params': {'amount': expected_tiyin, 'account': {'order_id': order_id}}},
            format='json',
            HTTP_AUTHORIZATION=good_auth,
        )
        self.assertTrue(chk_res.data['result']['allow'])

        crt_res = self.client.post(
            url,
            {'id': 3, 'method': 'CreateTransaction', 'params': {'id': 'pm-sub-tx-1', 'amount': expected_tiyin, 'account': {'order_id': order_id}}},
            format='json',
            HTTP_AUTHORIZATION=good_auth,
        )
        self.assertEqual(crt_res.data['result']['state'], 1)

        perf_res = self.client.post(
            url,
            {'id': 4, 'method': 'PerformTransaction', 'params': {'id': 'pm-sub-tx-1'}},
            format='json',
            HTTP_AUTHORIZATION=good_auth,
        )
        self.assertEqual(perf_res.data['result']['state'], 2)

        self.subscription.refresh_from_db()
        self.assertEqual(self.subscription.plan, 'PRO')
        self.assertEqual(self.subscription.max_doctors, 50)
        self.assertAlmostEqual(
            (self.subscription.current_period_end - prev_end).total_seconds(),
            30 * 86400,
            delta=5,
        )
        first_end = self.subscription.current_period_end

        # Repeat PerformTransaction is idempotent (does not add another 30 days)
        perf_repeat = self.client.post(
            url,
            {'id': 5, 'method': 'PerformTransaction', 'params': {'id': 'pm-sub-tx-1'}},
            format='json',
            HTTP_AUTHORIZATION=good_auth,
        )
        self.assertEqual(perf_repeat.data['result']['state'], 2)
        self.subscription.refresh_from_db()
        self.assertEqual(self.subscription.current_period_end, first_end)

        chk_tx = self.client.post(
            url,
            {'id': 6, 'method': 'CheckTransaction', 'params': {'id': 'pm-sub-tx-1'}},
            format='json',
            HTTP_AUTHORIZATION=good_auth,
        )
        self.assertEqual(chk_tx.data['result']['state'], 2)

    @override_settings(
        PLATFORM_CLICK_SERVICE_ID='77777',
        PLATFORM_CLICK_SECRET_KEY='plat-click-secret',
    )
    def test_live_billing_click_webhook_extends_subscription_idempotently(self):
        admin_h = self._headers(7101)
        prev_end = self.subscription.current_period_end

        co_res = self.client.post(
            reverse('clinic-subscription-checkout'),
            {'plan': 'CLINIC', 'payment_method': 'CLICK'},
            format='json',
            **admin_h,
        )
        self.assertEqual(co_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(co_res.data['mode'], 'live')
        order_id = co_res.data['order_id']
        amount_str = f"{SUBSCRIPTION_PLANS['CLINIC']['price_uzs']:.2f}"
        sign_time = '2026-12-30 12:30:00'
        url = reverse('billing-click-webhook')

        # Invalid signature rejected
        bad_res = self.client.post(
            url,
            {
                'click_trans_id': 'c-101',
                'service_id': '77777',
                'merchant_trans_id': order_id,
                'amount': amount_str,
                'action': '0',
                'sign_time': sign_time,
                'sign_string': 'deadbeef',
            },
            format='json',
        )
        self.assertEqual(bad_res.data['error'], -1)

        # Prepare (action=0)
        prep_sign = hashlib.md5(f"c-10177777plat-click-secret{order_id}{amount_str}0{sign_time}".encode()).hexdigest()
        prep_res = self.client.post(
            url,
            {
                'click_trans_id': 'c-101',
                'service_id': '77777',
                'merchant_trans_id': order_id,
                'amount': amount_str,
                'action': '0',
                'sign_time': sign_time,
                'sign_string': prep_sign,
            },
            format='json',
        )
        self.assertEqual(prep_res.data['error'], 0)
        prep_id = prep_res.data['merchant_prepare_id']

        # Complete (action=1)
        comp_sign = hashlib.md5(
            f"c-10177777plat-click-secret{order_id}{prep_id}{amount_str}1{sign_time}".encode()
        ).hexdigest()
        comp_res = self.client.post(
            url,
            {
                'click_trans_id': 'c-101',
                'service_id': '77777',
                'merchant_trans_id': order_id,
                'merchant_prepare_id': prep_id,
                'amount': amount_str,
                'action': '1',
                'sign_time': sign_time,
                'sign_string': comp_sign,
            },
            format='json',
        )
        self.assertEqual(comp_res.data['error'], 0)

        self.subscription.refresh_from_db()
        self.assertEqual(self.subscription.plan, 'CLINIC')
        self.assertEqual(self.subscription.max_doctors, 5)
        self.assertAlmostEqual(
            (self.subscription.current_period_end - prev_end).total_seconds(),
            30 * 86400,
            delta=5,
        )
        first_end = self.subscription.current_period_end

        # Repeat Complete is idempotent
        comp_repeat = self.client.post(
            url,
            {
                'click_trans_id': 'c-101',
                'service_id': '77777',
                'merchant_trans_id': order_id,
                'merchant_prepare_id': prep_id,
                'amount': amount_str,
                'action': '1',
                'sign_time': sign_time,
                'sign_string': comp_sign,
            },
            format='json',
        )
        self.assertEqual(comp_repeat.data['error'], 0)
        self.subscription.refresh_from_db()
        self.assertEqual(self.subscription.current_period_end, first_end)

    def test_super_admin_actions_extend_suspend_and_confirm_invoice(self):
        from django.contrib import admin as django_admin
        from django.contrib.messages.storage.fallback import FallbackStorage
        from django.test import RequestFactory

        rf = RequestFactory()
        req = rf.post('/admin/')
        req.session = {}
        setattr(req, '_messages', FallbackStorage(req))

        sub_admin = django_admin.site._registry[ClinicSubscription]
        inv_admin = django_admin.site._registry[SubscriptionInvoice]

        prev_end = self.subscription.current_period_end
        sub_admin.extend_30_days(req, ClinicSubscription.objects.filter(pk=self.subscription.pk))
        self.subscription.refresh_from_db()
        self.assertAlmostEqual(
            (self.subscription.current_period_end - prev_end).total_seconds(),
            30 * 86400,
            delta=5,
        )

        sub_admin.suspend_subscriptions(req, ClinicSubscription.objects.filter(pk=self.subscription.pk))
        self.subscription.refresh_from_db()
        self.assertEqual(self.subscription.status, ClinicSubscription.Status.SUSPENDED)

        inv = SubscriptionInvoice.objects.create(
            clinic=self.clinic,
            plan='PRO',
            amount=SUBSCRIPTION_PLANS['PRO']['price_uzs'],
            period_days=30,
            payment_method=SubscriptionInvoice.PaymentMethod.MANUAL,
            status=SubscriptionInvoice.Status.PENDING,
            order_id='SUB-ADMIN-TEST-1',
        )
        inv_admin.confirm_paid_and_extend(req, SubscriptionInvoice.objects.filter(pk=inv.pk))
        inv.refresh_from_db()
        self.subscription.refresh_from_db()
        self.assertEqual(inv.status, SubscriptionInvoice.Status.PAID)
        self.assertIsNotNone(inv.paid_at)
        self.assertEqual(self.subscription.status, ClinicSubscription.Status.ACTIVE)
        self.assertEqual(self.subscription.plan, 'PRO')
        self.assertEqual(self.subscription.max_doctors, 50)


@override_settings(
    DEBUG=False,
    TELEGRAM_BOT_TOKEN='888888:web-auth-test-bot',
    TELEGRAM_BOT_USERNAME='WebAuthTestBot',
)
class WebAuthTests(APITestCase):
    def setUp(self):
        self.clinic_a = Clinic.objects.create(slug='web-alpha', name='Web Alpha')
        self.clinic_b = Clinic.objects.create(slug='web-beta', name='Web Beta')
        ClinicSubscription.objects.create(
            clinic=self.clinic_a,
            plan=ClinicSubscription.Plan.CLINIC,
            status=ClinicSubscription.Status.ACTIVE,
            max_doctors=5,
            current_period_end=timezone.now() + timedelta(days=20),
        )
        ClinicSubscription.objects.create(
            clinic=self.clinic_b,
            plan=ClinicSubscription.Plan.SOLO,
            status=ClinicSubscription.Status.ACTIVE,
            max_doctors=1,
            current_period_end=timezone.now() + timedelta(days=20),
        )
        self.admin_a = ClinicMember(
            clinic=self.clinic_a,
            role=ClinicMember.Role.CLINIC_ADMIN,
            full_name='Dr. Alpha',
            phone='+998901110001',
            telegram_user_id=50101,
        )
        self.admin_a.set_web_password('secret123')
        self.admin_a.save()

        self.patient_a = Patient.objects.create(
            clinic=self.clinic_a,
            first_name='Alice',
            phone='+998901119999',
        )
        self.patient_b = Patient.objects.create(
            clinic=self.clinic_b,
            first_name='Bob',
            phone='+998902229999',
        )

    def test_password_login_session_access_tenant_isolation_and_logout(self):
        # Without auth, portal/role tells web clients to log in when DEBUG=False
        role_unauth = self.client.get(reverse('portal-role'), HTTP_X_CLINIC_SLUG='web-alpha')
        self.assertEqual(role_unauth.status_code, status.HTTP_200_OK)
        self.assertTrue(role_unauth.data['requires_web_login'])

        # Wrong password rejected
        bad = self.client.post(
            reverse('web-auth-login'),
            {'phone': '+998 90 111 00 01', 'password': 'wrong'},
            format='json',
        )
        self.assertEqual(bad.status_code, status.HTTP_401_UNAUTHORIZED)

        # Correct password issues Bearer token
        ok = self.client.post(
            reverse('web-auth-login'),
            {'phone': '+998 90 111 00 01', 'password': 'secret123', 'device_name': 'Mac Chrome'},
            format='json',
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        token = ok.data['token']
        self.assertEqual(ok.data['clinic']['slug'], 'web-alpha')
        self.assertEqual(ok.data['staff_role'], ClinicMember.Role.CLINIC_ADMIN)
        self.assertTrue(StaffAuthSession.objects.filter(member=self.admin_a).exists())

        auth_h = {'HTTP_AUTHORIZATION': f'Bearer {token}'}

        # /api/auth/me/ returns authenticated member
        me = self.client.get(reverse('web-auth-me'), **auth_h)
        self.assertEqual(me.status_code, status.HTTP_200_OK)
        self.assertTrue(me.data['authenticated'])

        # /api/portal/role/ recognizes Bearer token without Telegram initData
        role_ok = self.client.get(reverse('portal-role'), HTTP_X_CLINIC_SLUG='web-alpha', **auth_h)
        self.assertEqual(role_ok.status_code, status.HTTP_200_OK)
        self.assertEqual(role_ok.data['auth_mode'], 'web_token')
        self.assertFalse(role_ok.data['requires_web_login'])

        # Without X-Clinic-Slug, middleware resolves Clinic A from Bearer session
        list_res = self.client.get(reverse('patient-list'), **auth_h)
        self.assertEqual(list_res.status_code, status.HTTP_200_OK)
        names = [p['first_name'] for p in list_res.data['results']]
        self.assertEqual(names, ['Alice'])

        # Clinic A Bearer token cannot access Clinic B
        cross_res = self.client.get(reverse('patient-list'), HTTP_X_CLINIC_SLUG='web-beta', **auth_h)
        self.assertEqual(cross_res.status_code, status.HTTP_403_FORBIDDEN)

        # Logout revokes token immediately
        logout_res = self.client.post(reverse('web-auth-logout'), **auth_h)
        self.assertEqual(logout_res.status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get(reverse('web-auth-me'), **auth_h).status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.get(reverse('portal-role'), HTTP_X_CLINIC_SLUG='web-alpha', **auth_h).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_multi_clinic_phone_disambiguation_on_login(self):
        dup_b = ClinicMember(
            clinic=self.clinic_b,
            role=ClinicMember.Role.DENTIST,
            full_name='Dr. Alpha Beta',
            phone='+998901110001',
        )
        dup_b.set_web_password('betapass1')
        dup_b.save()

        ambig = self.client.post(
            reverse('web-auth-login'),
            {'phone': '+998901110001', 'password': 'betapass1'},
            format='json',
        )
        self.assertEqual(ambig.status_code, status.HTTP_400_BAD_REQUEST)
        slugs = {c['slug'] for c in ambig.data['clinics']}
        self.assertEqual(slugs, {'web-alpha', 'web-beta'})

        scoped = self.client.post(
            reverse('web-auth-login'),
            {'phone': '+998901110001', 'password': 'betapass1', 'clinic_slug': 'web-beta'},
            format='json',
        )
        self.assertEqual(scoped.status_code, status.HTTP_200_OK)
        self.assertEqual(scoped.data['clinic']['slug'], 'web-beta')

    @patch('clinic.auth_views.send_telegram_message')
    def test_telegram_otp_request_and_verify_flow(self, mock_send):
        req_res = self.client.post(
            reverse('web-auth-request-otp'),
            {'phone': '+998901110001'},
            format='json',
        )
        self.assertEqual(req_res.status_code, status.HTTP_200_OK)
        self.assertEqual(req_res.data['sent_via'], 'telegram')
        mock_send.assert_called_once()
        sent_text = mock_send.call_args.args[1]
        import re
        match = re.search(r'\b(\d{6})\b', sent_text)
        self.assertIsNotNone(match)
        otp_code = match.group(1)

        # Wrong code fails and increments attempts
        wrong_res = self.client.post(
            reverse('web-auth-verify-otp'),
            {'phone': '+998901110001', 'code': '000000' if otp_code != '000000' else '111111'},
            format='json',
        )
        self.assertEqual(wrong_res.status_code, status.HTTP_401_UNAUTHORIZED)
        otp_row = StaffLoginOTP.objects.get(member=self.admin_a)
        self.assertEqual(otp_row.attempts, 1)

        # Correct code issues Bearer token
        ok_res = self.client.post(
            reverse('web-auth-verify-otp'),
            {'phone': '+998901110001', 'code': otp_code},
            format='json',
        )
        self.assertEqual(ok_res.status_code, status.HTTP_200_OK)
        self.assertIn('token', ok_res.data)

        # Reusing used OTP fails
        reuse_res = self.client.post(
            reverse('web-auth-verify-otp'),
            {'phone': '+998901110001', 'code': otp_code},
            format='json',
        )
        self.assertEqual(reuse_res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_clinic_register_with_admin_password_allows_web_login(self):
        reg = self.client.post(
            reverse('clinic-register'),
            {
                'name': 'Yangi Klinika',
                'slug': 'yangi-klinika',
                'phone': '+998905556677',
                'admin_name': 'Dr. Jamshid',
                'admin_password': 'strongpassword',
                'admin_telegram_user_id': 998877,
            },
            format='json',
        )
        self.assertEqual(reg.status_code, status.HTTP_201_CREATED)
        self.assertTrue(reg.data['admin_member']['has_web_password'])
        # Register auto-issues a valid Bearer token for immediate login
        self.assertTrue(bool(reg.data.get('token')))
        me_res = self.client.get(
            reverse('web-auth-me'),
            HTTP_AUTHORIZATION=f"Bearer {reg.data['token']}",
        )
        self.assertEqual(me_res.status_code, status.HTTP_200_OK)
        self.assertEqual(me_res.data['clinic']['slug'], 'yangi-klinika')

        # Shared Mini App routes registered admin directly to their own clinic when no slug is passed
        init_payload = {
            'auth_date': str(int(time.time())),
            'user': json.dumps({'id': 998877, 'first_name': 'Jamshid'}),
        }
        dcs = '\n'.join(f'{k}={v}' for k, v in sorted(init_payload.items()))
        sk = hmac.new(b'WebAppData', b'888888:web-auth-test-bot', hashlib.sha256).digest()
        init_payload['hash'] = hmac.new(sk, dcs.encode(), hashlib.sha256).hexdigest()
        role_res = self.client.get(
            reverse('portal-role'),
            HTTP_X_TELEGRAM_INIT_DATA=urlencode(init_payload),
        )
        self.assertEqual(role_res.status_code, status.HTTP_200_OK)
        self.assertEqual(role_res.data['role'], 'dentist')
        self.assertEqual(role_res.data['clinic']['slug'], 'yangi-klinika')

        login = self.client.post(
            reverse('web-auth-login'),
            {'phone': '+998905556677', 'password': 'strongpassword', 'clinic_slug': 'yangi-klinika'},
            format='json',
        )
        self.assertEqual(login.status_code, status.HTTP_200_OK)
        self.assertEqual(login.data['clinic']['slug'], 'yangi-klinika')

    def test_reset_clinic_data_command_isolates_target_clinic(self):
        call_command('reset_clinic_data', clinic='web-alpha', reset_profile=True, yes=True)
        self.assertEqual(Patient.objects.filter(clinic=self.clinic_a).count(), 0)
        self.assertEqual(Patient.objects.filter(clinic=self.clinic_b).count(), 1)
        profile_a = ClinicProfile.objects.get(clinic=self.clinic_a)
        self.assertEqual(profile_a.doctor_name, '')
        self.assertEqual(profile_a.phone, '')


class LogicAuditRegressionTests(APITestCase):
    def setUp(self):
        from .portal_views import invalidate_patient_chat_cache
        invalidate_patient_chat_cache()
        self.clinic_a = Clinic.objects.create(slug='audit-alpha', name='Audit Alpha', phone='+998901110011')
        self.clinic_b = Clinic.objects.create(slug='audit-beta', name='Audit Beta', phone='+998902220022')
        self.sub_a = ClinicSubscription.objects.create(
            clinic=self.clinic_a,
            plan=ClinicSubscription.Plan.CLINIC,
            status=ClinicSubscription.Status.ACTIVE,
            max_doctors=5,
            current_period_end=timezone.now() + timedelta(days=15),
        )
        self.admin_a = ClinicMember.objects.create(
            clinic=self.clinic_a,
            role=ClinicMember.Role.CLINIC_ADMIN,
            full_name='Admin A',
            telegram_user_id=41001,
            phone='+998901110011',
        )
        self.dentist_a = ClinicMember.objects.create(
            clinic=self.clinic_a,
            role=ClinicMember.Role.DENTIST,
            full_name='Dentist A',
            telegram_user_id=41002,
            phone='+998901110012',
        )
        self.recep_a = ClinicMember.objects.create(
            clinic=self.clinic_a,
            role=ClinicMember.Role.RECEPTIONIST,
            full_name='Recep A',
            telegram_user_id=41003,
            phone='+998901110013',
        )
        self.dentist_b = ClinicMember.objects.create(
            clinic=self.clinic_b,
            role=ClinicMember.Role.CLINIC_ADMIN,
            full_name='Dr. Beta',
            telegram_user_id=42001,
            phone='+998902220022',
        )

    def _make_init_data(self, user_id, bot_token='777777:audit-bot', start_param=''):
        data = {
            'auth_date': str(int(time.time())),
            'user': json.dumps({'id': user_id, 'first_name': 'Audit', 'username': f'u{user_id}'}),
        }
        if start_param:
            data['start_param'] = start_param
        dcs = '\n'.join(f'{k}={v}' for k, v in sorted(data.items()))
        sk = hmac.new(b'WebAppData', bot_token.encode(), hashlib.sha256).digest()
        data['hash'] = hmac.new(sk, dcs.encode(), hashlib.sha256).hexdigest()
        return urlencode(data)

    @override_settings(DEBUG=False, TELEGRAM_BOT_TOKEN='', DENTIST_TELEGRAM_IDS=frozenset())
    def test_production_denies_unauthenticated_when_members_exist_even_without_bot_token(self):
        res = self.client.get(reverse('patient-list'), HTTP_X_CLINIC_SLUG='audit-alpha')
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    @override_settings(DEBUG=False, TELEGRAM_BOT_TOKEN='777777:audit-bot')
    def test_dentist_cannot_cancel_or_change_status_of_another_doctors_appointment(self):
        patient = Patient.objects.create(clinic=self.clinic_a, first_name='P1', phone='+998903330001')
        appt_admin = Appointment.objects.create(
            clinic=self.clinic_a,
            doctor=self.admin_a,
            patient=patient,
            appointment_time=timezone.now() + timedelta(days=1),
        )
        dentist_h = {
            'HTTP_X_CLINIC_SLUG': 'audit-alpha',
            'HTTP_X_TELEGRAM_INIT_DATA': self._make_init_data(41002),
        }
        self.assertEqual(
            self.client.post(reverse('appointment-cancel', kwargs={'pk': appt_admin.pk}), **dentist_h).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.patch(
                reverse('appointment-change-status', kwargs={'pk': appt_admin.pk}),
                {'status': Appointment.Status.COMPLETED},
                format='json',
                **dentist_h,
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    @override_settings(DEBUG=False, TELEGRAM_BOT_TOKEN='777777:audit-bot')
    def test_serializer_guards_doctor_role_payment_patient_and_treatment_doctor_sync(self):
        admin_h = {
            'HTTP_X_CLINIC_SLUG': 'audit-alpha',
            'HTTP_X_TELEGRAM_INIT_DATA': self._make_init_data(41001),
        }
        p1 = Patient.objects.create(clinic=self.clinic_a, first_name='P1', phone='+998903330011')
        p2 = Patient.objects.create(clinic=self.clinic_a, first_name='P2', phone='+998903330012')
        appt = Appointment.objects.create(
            clinic=self.clinic_a,
            doctor=self.admin_a,
            patient=p1,
            appointment_time=timezone.now() + timedelta(days=1),
        )
        tr = Treatment.objects.create(
            clinic=self.clinic_a,
            doctor=self.admin_a,
            appointment=appt,
            procedure_name='Plomba',
            price=Decimal('300000.00'),
        )

        # Assigning RECEPTIONIST as doctor fails
        bad_doc = self.client.patch(
            reverse('appointment-detail', kwargs={'pk': appt.pk}),
            {'doctor_id': self.recep_a.id},
            format='json',
            **admin_h,
        )
        self.assertEqual(bad_doc.status_code, status.HTTP_400_BAD_REQUEST)

        # Reassigning appointment doctor syncs linked treatment.doctor
        ok_reassign = self.client.patch(
            reverse('appointment-detail', kwargs={'pk': appt.pk}),
            {'doctor_id': self.dentist_a.id},
            format='json',
            **admin_h,
        )
        self.assertEqual(ok_reassign.status_code, status.HTTP_200_OK)
        tr.refresh_from_db()
        self.assertEqual(tr.doctor_id, self.dentist_a.id)

        # Payment pointing to another patient's appointment fails
        bad_pay = self.client.post(
            reverse('payment-list'),
            {'patient': p2.id, 'appointment': appt.id, 'amount_paid': '100000.00', 'payment_method': 'CASH'},
            format='json',
            **admin_h,
        )
        self.assertEqual(bad_pay.status_code, status.HTTP_400_BAD_REQUEST)

    @override_settings(
        DEBUG=False,
        TELEGRAM_BOT_TOKEN='777777:audit-bot',
        TELEGRAM_WEBHOOK_SECRET='audit-secret',
        TELEGRAM_WEBAPP_URL='https://dental-crm-delta.vercel.app',
    )
    @patch('clinic.telegram_views.send_telegram_message')
    def test_shared_bot_start_recognizes_other_clinic_dentist_and_clears_one_time_token(self, mock_send):
        # Dentist on clinic B sending /start to shared bot gets clinic B dentist greeting (not patient!)
        res = self.client.post(
            reverse('telegram-webhook'),
            data=json.dumps({
                'message': {
                    'chat': {'id': 42001, 'type': 'private'},
                    'from': {'id': 42001, 'first_name': 'BetaDoc'},
                    'text': '/start',
                }
            }),
            content_type='application/json',
            HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN='audit-secret',
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.assertEqual(res.json()['role'], 'dentist')
        self.assertEqual(res.json()['clinic'], 'audit-beta')
        self.assertFalse(Patient.objects.filter(telegram_chat_id=42001).exists())
        sent_markup = mock_send.call_args.kwargs['reply_markup']
        self.assertIn('?clinic=audit-beta', sent_markup['inline_keyboard'][0][0]['web_app']['url'])

        # One-time startapp token resolves patient's clinic in portal_role_view and clears after linking
        p_beta = Patient.objects.create(
            clinic=self.clinic_b,
            first_name='PatientBeta',
            phone='+998904440001',
            telegram_link_token='one-time-beta-tok',
            telegram_link_expires_at=timezone.now() + timedelta(minutes=20),
        )
        role_res = self.client.get(
            reverse('portal-role'),
            HTTP_X_TELEGRAM_INIT_DATA=self._make_init_data(771122, start_param='one-time-beta-tok'),
        )
        self.assertEqual(role_res.status_code, status.HTTP_200_OK)
        self.assertEqual(role_res.data['role'], 'patient')
        self.assertEqual(role_res.data['clinic']['slug'], 'audit-beta')

        link_res = self.client.post(
            reverse('telegram-link-webapp'),
            data=json.dumps({'start_param': 'one-time-beta-tok'}),
            content_type='application/json',
            HTTP_X_TELEGRAM_INIT_DATA=self._make_init_data(771122, start_param='one-time-beta-tok'),
        )
        self.assertEqual(link_res.status_code, status.HTTP_200_OK)
        p_beta.refresh_from_db()
        self.assertEqual(p_beta.telegram_chat_id, 771122)
        self.assertIsNone(p_beta.telegram_link_token)
        self.assertIsNone(p_beta.telegram_link_expires_at)

    def test_merge_preserves_chat_messages_and_profile_patch_syncs_clinic(self):
        from .telegram_views import _merge_telegram_onboarding_patient
        p_owner = Patient.objects.create(clinic=self.clinic_a, first_name='Real', phone='+998905550001')
        p_stub = Patient.objects.create(clinic=self.clinic_a, first_name='Stub', telegram_chat_id=990011)
        ChatMessage.objects.create(
            clinic=self.clinic_a,
            patient=p_stub,
            sender_role=ChatMessage.SenderRole.PATIENT,
            text='Salom doktor!',
        )
        merged = _merge_telegram_onboarding_patient(
            stub_patient=p_stub,
            phone_owner=p_owner,
            chat_id=990011,
            username='real_user',
        )
        self.assertEqual(merged.id, p_owner.id)
        self.assertEqual(ChatMessage.objects.filter(patient=p_owner).count(), 1)

        with override_settings(DEBUG=False, TELEGRAM_BOT_TOKEN='777777:audit-bot'):
            admin_h = {
                'HTTP_X_CLINIC_SLUG': 'audit-alpha',
                'HTTP_X_TELEGRAM_INIT_DATA': self._make_init_data(41001),
            }
            prof_res = self.client.patch(
                reverse('clinic-profile'),
                {'clinic_name': 'Audit Alpha Renamed', 'phone': '+998909998877'},
                format='json',
                **admin_h,
            )
            self.assertEqual(prof_res.status_code, status.HTTP_200_OK)
            self.clinic_a.refresh_from_db()
            self.assertEqual(self.clinic_a.name, 'Audit Alpha Renamed')
            self.assertEqual(self.clinic_a.phone, '+998909998877')

    @override_settings(
        PLATFORM_PAYME_MERCHANT_ID='audit-mid',
        PLATFORM_PAYME_SECRET_KEY='audit-sec',
    )
    def test_billing_payme_cancel_after_paid_rolls_back_subscription_period(self):
        import base64
        self.sub_a.current_period_end = timezone.now() + timedelta(days=5)
        self.sub_a.save(update_fields=['current_period_end'])
        prev_end = self.sub_a.current_period_end
        inv = SubscriptionInvoice.objects.create(
            clinic=self.clinic_a,
            plan='CLINIC',
            amount=SUBSCRIPTION_PLANS['CLINIC']['price_uzs'],
            period_days=30,
            payment_method=SubscriptionInvoice.PaymentMethod.PAYME,
            status=SubscriptionInvoice.Status.PAID,
            order_id='SUB-AUDIT-CANCEL-1',
            external_id='pm-cancel-1',
            transaction_id='pm-cancel-1',
            paid_at=timezone.now(),
        )
        self.sub_a.current_period_end = prev_end + timedelta(days=30)
        self.sub_a.save(update_fields=['current_period_end'])

        auth = 'Basic ' + base64.b64encode(b'Paycom:audit-sec').decode()
        res = self.client.post(
            reverse('billing-payme-webhook'),
            {'id': 9, 'method': 'CancelTransaction', 'params': {'id': 'pm-cancel-1', 'reason': 5}},
            format='json',
            HTTP_AUTHORIZATION=auth,
        )
        self.assertEqual(res.data['result']['state'], -2)
        inv.refresh_from_db()
        self.sub_a.refresh_from_db()
        self.assertEqual(inv.status, SubscriptionInvoice.Status.CANCELLED)
        self.assertAlmostEqual(
            (self.sub_a.current_period_end - prev_end).total_seconds(),
            0,
            delta=5,
        )
