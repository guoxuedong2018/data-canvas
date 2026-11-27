"""Run with python3 -m unittest discover -s server/python-executor -p 'test_*.py'."""

import os
import time
import unittest
from unittest.mock import patch

from executor import execute_python_code, validate_code
from service_auth import executor_token_configured, verify_executor_token


class ExecutorTests(unittest.TestCase):
    def test_infinite_loop_is_killed_and_the_next_execution_succeeds(self):
        started = time.monotonic()
        result = execute_python_code('def main(input):\n    while True: pass', {}, 1)
        self.assertFalse(result['success'])
        self.assertIn('执行超时', result['error'])
        self.assertLess(time.monotonic() - started, 4)
        self.assertEqual(
            execute_python_code('def main(input):\n    return {"result": "ok"}', {}),
            {'success': True, 'output': 'ok'},
        )

    def test_helpers_and_imports_share_the_main_functions_namespace(self):
        code = '''import math
FACTOR = 2
def helper(value):
    return math.sqrt(value) * FACTOR
def main(input):
    print("this must not corrupt the JSON response")
    return {"result": helper(input["value"])}
'''
        self.assertEqual(execute_python_code(code, {'value': 9}), {'success': True, 'output': '6.0'})

    def test_child_does_not_inherit_service_secrets_or_the_app_directory(self):
        code = '''from urllib import request
def main(input):
    return {"result": request.os.environ.get("DC_TEST_SECRET", "missing")}
'''
        with patch.dict(os.environ, {'DC_TEST_SECRET': 'must-never-be-inherited'}):
            self.assertEqual(execute_python_code(code, {}), {'success': True, 'output': 'missing'})
        code = '''from urllib import request
def main(input):
    return {"result": request.os.getcwd()}
'''
        result = execute_python_code(code, {})
        self.assertTrue(result['success'])
        self.assertIn('dc-python-', result['output'])
        self.assertFalse(os.path.exists(result['output']), 'the temporary working directory is removed')

    def test_import_validation_checks_every_alias_and_semicolon_statement(self):
        for statement in ('import math, os', 'import math; import os', 'from os import environ'):
            valid, _ = validate_code(f'{statement}\ndef main(input):\n    return "x"')
            self.assertFalse(valid, statement)

    def test_non_string_results_are_serialized(self):
        self.assertEqual(
            execute_python_code('def main(input):\n    return {"result": [1, 2]}', {}),
            {'success': True, 'output': '[1, 2]'},
        )

    def test_dotted_import_keeps_standard_python_import_semantics(self):
        code = '''import urllib.parse
def main(input):
    return {"result": urllib.parse.urlencode({"a": "b"})}
'''
        self.assertEqual(execute_python_code(code, {}), {'success': True, 'output': 'a=b'})

    def test_dunder_getattr_and_relative_imports_are_blocked(self):
        valid, _ = validate_code('from . import executor\ndef main(input):\n    return "x"')
        self.assertFalse(valid)
        result = execute_python_code('def main(input):\n    return getattr((), "__cl" + "ass__")', {})
        self.assertFalse(result['success'])
        self.assertIn('禁止访问属性', result['error'])
        normal = execute_python_code('def main(input):\n    return getattr("abc", "upper")()', {})
        self.assertEqual(normal, {'success': True, 'output': 'ABC'})


class ExecutorAuthenticationTests(unittest.TestCase):
    def test_missing_configuration_rejects_every_request(self):
        with patch.dict(os.environ, {'PYTHON_EXECUTOR_TOKEN': ''}):
            self.assertFalse(executor_token_configured())
            self.assertFalse(verify_executor_token(None))
            self.assertFalse(verify_executor_token('Bearer anything'))

    def test_only_the_configured_bearer_credential_is_accepted(self):
        with patch.dict(os.environ, {'PYTHON_EXECUTOR_TOKEN': 'test-service-token'}):
            self.assertTrue(executor_token_configured())
            self.assertFalse(verify_executor_token(None))
            self.assertFalse(verify_executor_token('Bearer wrong'))
            self.assertFalse(verify_executor_token('test-service-token'))
            self.assertTrue(verify_executor_token('Bearer test-service-token'))


if __name__ == '__main__':
    unittest.main()
