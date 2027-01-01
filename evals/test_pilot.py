import contextlib
import io
import os
import sys
import unittest
from unittest import mock

import pilot


class ParseArgsTests(unittest.TestCase):
    def parse(self, *args):
        argv = ["pilot.py", "/tmp/qa-testers-pilot-parse-test", *args]
        with mock.patch.object(sys, "argv", argv), contextlib.redirect_stderr(io.StringIO()):
            return pilot.parse_args()

    def assertParseError(self, *args):
        with self.assertRaises(SystemExit) as caught:
            self.parse(*args)
        self.assertEqual(caught.exception.code, 2)

    def test_rejects_negative_cached_price(self):
        self.assertParseError("--prices", "1", "1", "-0.01")

    def test_rejects_non_finite_prices(self):
        for value in ("nan", "inf", "-inf"):
            with self.subTest(value=value):
                self.assertParseError("--prices", value, "1", "1")

    def test_rejects_non_finite_budget(self):
        with mock.patch.dict(os.environ, {"MISTRAL_API_KEY": "parse-test-only"}):
            self.assertParseError(
                "--real",
                "--prices", "1", "1", "0",
                "--suite-max-price", "nan",
                "--suite-max-tokens", "1000",
                "--suite-minutes", "30",
            )

    def test_accepts_zero_cached_price(self):
        args = self.parse("--prices", "1", "1", "0")
        self.assertEqual(args.prices, (1.0, 1.0, 0.0))


if __name__ == "__main__":
    unittest.main()
