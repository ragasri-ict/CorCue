# SPDX-License-Identifier: GPL-3.0-only
# Copyright (C) 2026 G Ragasri (ragasri-ict) — See LICENSE.

"""Vercel Python serverless entrypoint exposing the CorCue FastAPI app."""

from __future__ import annotations

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from corcue.api import app  # noqa: E402,F401
