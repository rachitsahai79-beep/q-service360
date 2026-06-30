#!/bin/bash
cd "$(dirname "$0")"
export QS360_PORT=8080
echo "Installing / updating dependencies..."
python3 -m pip install -r backend/requirements.txt
echo "Starting Q-Service360 (waitress) on port $QS360_PORT ..."
python3 run_server.py
