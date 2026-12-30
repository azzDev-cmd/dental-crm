import base64
import hashlib
import hmac
import secrets

from django.conf import settings

_PREFIX = 'enc:v1:'


def _derive_keys(purpose):
    secret_key = (getattr(settings, 'SECRET_KEY', '') or 'dental-crm-fallback-key').encode('utf-8')
    return hashlib.sha256(f'dental-crm:{purpose}:'.encode('utf-8') + secret_key).digest()


def _keystream(enc_key, nonce, length):
    blocks = []
    counter = 0
    total = 0
    while total < length:
        block = hashlib.sha256(enc_key + nonce + counter.to_bytes(4, 'big')).digest()
        blocks.append(block)
        total += len(block)
        counter += 1
    return b''.join(blocks)[:length]


def encrypt_secret(plaintext):
    """Encrypt a secret string using authenticated XOR-SHA256 stream + HMAC-SHA256 tag."""
    value = str(plaintext or '')
    if not value:
        return ''
    if value.startswith(_PREFIX):
        return value

    enc_key = _derive_keys('enc')
    mac_key = _derive_keys('mac')
    nonce = secrets.token_bytes(16)
    raw = value.encode('utf-8')
    stream = _keystream(enc_key, nonce, len(raw))
    ciphertext = bytes(b ^ s for b, s in zip(raw, stream))
    tag = hmac.new(mac_key, nonce + ciphertext, hashlib.sha256).digest()
    encoded = base64.urlsafe_b64encode(nonce + tag + ciphertext).decode('ascii')
    return f'{_PREFIX}{encoded}'


def decrypt_secret(stored):
    """Decrypt a secret encrypted by `encrypt_secret`; gracefully handles empty or legacy plaintext."""
    value = str(stored or '')
    if not value:
        return ''
    if not value.startswith(_PREFIX):
        return value

    encoded = value[len(_PREFIX):]
    try:
        blob = base64.urlsafe_b64decode(encoded.encode('ascii'))
    except Exception:
        return ''
    if len(blob) < 48:
        return ''

    nonce = blob[:16]
    tag = blob[16:48]
    ciphertext = blob[48:]
    enc_key = _derive_keys('enc')
    mac_key = _derive_keys('mac')
    expected_tag = hmac.new(mac_key, nonce + ciphertext, hashlib.sha256).digest()
    if not hmac.compare_digest(tag, expected_tag):
        return ''

    stream = _keystream(enc_key, nonce, len(ciphertext))
    raw = bytes(b ^ s for b, s in zip(ciphertext, stream))
    try:
        return raw.decode('utf-8')
    except UnicodeDecodeError:
        return ''


def mask_secret(plaintext):
    """Return a short masked preview of a secret (e.g. '****1234') without leaking sensitive bytes."""
    value = str(plaintext or '').strip()
    if not value:
        return ''
    if len(value) <= 4:
        return '****'
    return f'****{value[-4:]}'
