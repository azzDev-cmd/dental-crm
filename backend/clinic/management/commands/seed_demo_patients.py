from datetime import date

from django.core.management.base import BaseCommand
from django.db import transaction

from clinic.models import Clinic, Patient

DEMO_SEED_TAG = '[DEMO_SEED]'

DEMO_PATIENTS = [
    {
        'first_name': 'Aziza',
        'last_name': 'Karimova',
        'phone': '+998900100001',
        'telegram_username': 'aziza_karimova_demo',
        'birth_date': date(1996, 3, 14),
        'note': "Profilaktik ko'rik va tish toshini tozalash.",
    },
    {
        'first_name': 'Sardor',
        'last_name': 'Rustamov',
        'phone': '+998940100002',
        'telegram_username': 'sardor_rustamov_demo',
        'birth_date': date(1991, 7, 22),
        'note': "Pastki oziq tishida karies belgilari.",
    },
    {
        'first_name': 'Madina',
        'last_name': 'Tursunova',
        'phone': '+998900100003',
        'telegram_username': None,
        'birth_date': date(1999, 11, 5),
        'note': "Breket nazorati uchun ro'yxatga olindi.",
    },
    {
        'first_name': 'Javohir',
        'last_name': 'Ergashev',
        'phone': '+998940100004',
        'telegram_username': 'javohir_ergashev_demo',
        'birth_date': date(1988, 1, 19),
        'note': "Anesteziyaga sezgirligi past, qo'shimcha tekshiruv kerak.",
    },
    {
        'first_name': 'Dilnoza',
        'last_name': 'Qodirova',
        'phone': '+998900100005',
        'telegram_username': 'dilnoza_qodirova_demo',
        'birth_date': date(1994, 5, 28),
        'note': "Oldingi tishlarni oqartirish bo'yicha maslahat.",
    },
    {
        'first_name': 'Bekzod',
        'last_name': 'Xolmatov',
        'phone': '+998940100006',
        'telegram_username': None,
        'birth_date': date(1985, 9, 10),
        'note': "Implantatsiya rejasi tuzilgan.",
    },
    {
        'first_name': 'Sevara',
        'last_name': 'Normatova',
        'phone': '+998900100007',
        'telegram_username': 'sevara_normatova_demo',
        'birth_date': date(2000, 12, 3),
        'note': "Aql tishi bo'yicha rentgen ko'rigi.",
    },
    {
        'first_name': 'Oybek',
        'last_name': 'Ismoilov',
        'phone': '+998940100008',
        'telegram_username': 'oybek_ismoilov_demo',
        'birth_date': date(1993, 4, 17),
        'note': "Fotopolimer plomba almashtirish.",
    },
    {
        'first_name': 'Gulnora',
        'last_name': 'Sharipova',
        'phone': '+998900100009',
        'telegram_username': None,
        'birth_date': date(1979, 8, 25),
        'note': "Qon bosimi nazorat ostida.",
    },
    {
        'first_name': 'Temur',
        'last_name': 'Abdullayev',
        'phone': '+998940100010',
        'telegram_username': 'temur_abdullayev_demo',
        'birth_date': date(1997, 2, 11),
        'note': "Air Flow tozalash muolajasi.",
    },
    {
        'first_name': 'Mohira',
        'last_name': 'Saidova',
        'phone': '+998900100011',
        'telegram_username': 'mohira_saidova_demo',
        'birth_date': date(1995, 6, 30),
        'note': "Lidokainga allergiyasi yo'q.",
    },
    {
        'first_name': 'Shohruh',
        'last_name': 'Mirzayev',
        'phone': '+998940100012',
        'telegram_username': None,
        'birth_date': date(1989, 10, 8),
        'note': "Endodontik kanal davolash.",
    },
    {
        'first_name': 'Kamola',
        'last_name': 'Yusupova',
        'phone': '+998900100013',
        'telegram_username': 'kamola_yusupova_demo',
        'birth_date': date(2002, 1, 27),
        'note': "Rejaviy 6 oylik stomatologik ko'rik.",
    },
    {
        'first_name': 'Farrux',
        'last_name': 'Rahimov',
        'phone': '+998940100014',
        'telegram_username': 'farrux_rahimov_demo',
        'birth_date': date(1987, 3, 19),
        'note': "Yuqori jag'da protez tayyorlash.",
    },
    {
        'first_name': 'Nilufar',
        'last_name': 'Akramova',
        'phone': '+998900100015',
        'telegram_username': None,
        'birth_date': date(1998, 9, 14),
        'note': "Milklardagi sezuvchanlik bo'yicha murojaat.",
    },
    {
        'first_name': 'Umid',
        'last_name': 'Nazarov',
        'phone': '+998940100016',
        'telegram_username': 'umid_nazarov_demo',
        'birth_date': date(1990, 12, 21),
        'note': "Plomba qo'yish rejalashtirilgan.",
    },
    {
        'first_name': 'Zarina',
        'last_name': 'Umarova',
        'phone': '+998900100017',
        'telegram_username': 'zarina_umarova_demo',
        'birth_date': date(1992, 5, 6),
        'note': "Tish emalini mustahkamlash (ftorlash).",
    },
    {
        'first_name': 'Doston',
        'last_name': 'Hamidov',
        'phone': '+998940100018',
        'telegram_username': None,
        'birth_date': date(1996, 8, 12),
        'note': "Sport jarohatidan keyingi ko'rik.",
    },
    {
        'first_name': 'Shahnoza',
        'last_name': 'Boboyeva',
        'phone': '+998900100019',
        'telegram_username': 'shahnoza_boboyeva_demo',
        'birth_date': date(1984, 7, 4),
        'note': "Keramik qoplama o'rnatish maslahati.",
    },
    {
        'first_name': 'Sanjar',
        'last_name': 'Olimov',
        'phone': '+998940100020',
        'telegram_username': 'sanjar_olimov_demo',
        'birth_date': date(1994, 11, 18),
        'note': "Pastki 46-tish kanalini tozalash.",
    },
    {
        'first_name': 'Munisa',
        'last_name': 'Alimova',
        'phone': '+998900100021',
        'telegram_username': None,
        'birth_date': date(2001, 4, 2),
        'note': "Birinchi tashrif, umumiy diagnostika.",
    },
    {
        'first_name': 'Jahongir',
        'last_name': 'Sattorov',
        'phone': '+998940100022',
        'telegram_username': 'jahongir_sattorov_demo',
        'birth_date': date(1986, 6, 15),
        'note': "Tish olish amaliyotidan keyingi nazorat.",
    },
    {
        'first_name': 'Feruza',
        'last_name': 'Mamadaliyeva',
        'phone': '+998900100023',
        'telegram_username': 'feruza_mamadaliyeva_demo',
        'birth_date': date(1993, 10, 29),
        'note': "Estetik restavratsiya bo'yicha ko'rik.",
    },
    {
        'first_name': 'Bobomurod',
        'last_name': 'Tojiyev',
        'phone': '+998940100024',
        'telegram_username': None,
        'birth_date': date(1982, 2, 23),
        'note': "Parodontologik davolash kursi.",
    },
    {
        'first_name': 'Rayhona',
        'last_name': 'Jo‘rayeva',
        'phone': '+998900100025',
        'telegram_username': 'rayhona_jorayeva_demo',
        'birth_date': date(1998, 7, 9),
        'note': "Ultratovushli tozalash va sayqallash.",
    },
]


class Command(BaseCommand):
    help = "Vaqtinchalik namoyish uchun 25 ta [DEMO_SEED] belgili test bemorni yaratadi."

    @transaction.atomic
    def handle(self, *args, **options):
        created_count = 0
        existing_count = 0

        default_clinic = Clinic.get_default()
        for item in DEMO_PATIENTS:
            _, created = Patient.objects.get_or_create(
                clinic=default_clinic,
                phone=item['phone'],
                defaults={
                    'first_name': item['first_name'],
                    'last_name': item['last_name'],
                    'telegram_username': item['telegram_username'],
                    'birth_date': item['birth_date'],
                    'medical_notes': f"{DEMO_SEED_TAG} {item['note']}",
                },
            )
            if created:
                created_count += 1
            else:
                existing_count += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"{created_count} ta demo bemor yaratildi "
                f"({existing_count} ta allaqachon mavjud edi)."
            )
        )
