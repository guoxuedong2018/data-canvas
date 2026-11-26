"""Service-to-service authentication. No fallback credential is accepted."""

import hmac
import os
from typing import Optional


def executor_token_configured() -> bool:
    return bool(os.environ.get('PYTHON_EXECUTOR_TOKEN', '').strip())


def verify_executor_token(authorization: Optional[str]) -> bool:
    token = os.environ.get('PYTHON_EXECUTOR_TOKEN', '').strip()
    if not token or not authorization:
        return False
    return hmac.compare_digest(
        authorization.encode('utf-8'), f'Bearer {token}'.encode('utf-8')
    )
