import csv
import math
from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from threading import Lock

from flask import Flask, jsonify, render_template, request


app = Flask(__name__)

BASE_DIR = Path(__file__).resolve().parent
RESULTS_DIR = BASE_DIR / "results"
RESPONSES_FILE = RESULTS_DIR / "responses.csv"
CSV_COLUMNS = [
    "id",
    "timestamp",
    "user_id",
    "angle_deg",
]

csv_lock = Lock()


def ensure_results_file():
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    if not RESPONSES_FILE.exists():
        with RESPONSES_FILE.open("w", newline="", encoding="utf-8") as csv_file:
            writer = csv.DictWriter(csv_file, fieldnames=CSV_COLUMNS)
            writer.writeheader()
        return

    raw_csv = RESPONSES_FILE.read_text(encoding="utf-8")
    has_blank_lines = "\n\n" in raw_csv.replace("\r\n", "\n")

    with RESPONSES_FILE.open("r", newline="", encoding="utf-8") as csv_file:
        reader = csv.DictReader(csv_file)
        existing_columns = reader.fieldnames or []
        responses = migrate_responses(reader)

    if existing_columns != CSV_COLUMNS or has_blank_lines:
        write_responses(responses)


def format_angle(angle):
    return str(Decimal(str(angle)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def migrate_responses(rows):
    responses = []
    for index, row in enumerate(rows, start=1):
        raw_angle = row.get("angle_deg") or row.get("response_angle_deg")
        timestamp = row.get("timestamp", "").strip()
        user_id = (row.get("user_id") or row.get("participant_id") or "unknown").strip()

        if not raw_angle or not timestamp:
            continue

        try:
            angle = float(raw_angle)
        except (TypeError, ValueError):
            continue

        if not math.isfinite(angle) or angle < 0 or angle >= 360:
            continue

        responses.append(
            {
                "id": str(len(responses) + 1),
                "timestamp": timestamp,
                "user_id": user_id or "unknown",
                "angle_deg": format_angle(angle),
            }
        )

    return responses


def read_responses():
    ensure_results_file()
    with RESPONSES_FILE.open("r", newline="", encoding="utf-8") as csv_file:
        reader = csv.DictReader(csv_file)
        return migrate_responses(reader)


def write_responses(responses):
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    with RESPONSES_FILE.open("w", newline="", encoding="utf-8") as csv_file:
        writer = csv.DictWriter(csv_file, fieldnames=CSV_COLUMNS)
        writer.writeheader()
        writer.writerows(responses)


def next_response_id(responses):
    if not responses:
        return 1

    existing_ids = []
    for response in responses:
        try:
            existing_ids.append(int(response["id"]))
        except (KeyError, TypeError, ValueError):
            continue

    return max(existing_ids, default=0) + 1


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/save_response", methods=["POST"])
def save_response():
    data = request.get_json(silent=True) or {}
    user_id = str(data.get("user_id", "")).strip()

    if not user_id:
        return jsonify({"ok": False, "message": "User ID is required"}), 400

    try:
        angle = float(data.get("angle_deg"))
    except (TypeError, ValueError):
        return jsonify({"ok": False, "message": "Invalid response angle"}), 400

    if not math.isfinite(angle) or angle < 0 or angle >= 360:
        return jsonify({"ok": False, "message": "Invalid response angle"}), 400

    with csv_lock:
        responses = read_responses()
        response = {
            "id": str(next_response_id(responses)),
            "timestamp": datetime.now().isoformat(timespec="seconds"),
            "user_id": user_id,
            "angle_deg": format_angle(angle),
        }

        with RESPONSES_FILE.open("a", newline="", encoding="utf-8") as csv_file:
            writer = csv.DictWriter(csv_file, fieldnames=CSV_COLUMNS)
            writer.writerow(response)

    return jsonify({"ok": True, "message": "Response saved", "response": response})


@app.route("/undo", methods=["POST"])
def undo():
    with csv_lock:
        responses = read_responses()
        if not responses:
            return jsonify({"ok": False, "message": "No response to undo"}), 404

        removed_response = responses.pop()
        write_responses(responses)

    return jsonify(
        {
            "ok": True,
            "message": "Last response removed",
            "removed_response": removed_response,
        }
    )


if __name__ == "__main__":
    ensure_results_file()
    app.run(host="0.0.0.0", port=5000)
