#!/usr/bin/env python3
"""The bridge is pandora_discord_bridge.py now. This name is kept so a bridge already set up to run it (a service,
a crontab line, a Docker image) carries on unchanged after an update."""
import os
import runpy

runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pandora_discord_bridge.py'), run_name='__main__')
