# =====================================================================
# SMART INDUSTRY 360
# INTEGRATED INDUSTRIAL SAFETY MONITORING SYSTEM
#
# MODEL 1 : YOLO11 FIRE DETECTION
# MODEL 2 : YOLO11 PPE DETECTION
# MODEL 3 : YOLO11 FALLEN-PERSON DETECTION
# MODEL 4 : YOLO11 WORKER-FORKLIFT DETECTION
#
# CAMERA  : Laptop Webcam
# DISPLAY : OpenCV
# ALERT   : Windows Sound Alarm + Real-Time Web Dashboard Sync
#
# FEATURES:
# 1. Simultaneous fire, PPE, fall and worker-forklift detection
# 2. Real-time bounding boxes and confidence
# 3. Fire emergency sound alarm
# 4. PPE violation and possible-fall sound alarms
# 5. Automatic evidence image saving
# 6. Continuous camera monitoring
# 7. Automatic camera reconnection
# 8. Live FPS and system status
# 9. Manual screenshot and shutdown
# 10. Fall-event evidence image saving
# 11. Live Smart Industry 360 Web Dashboard telemetry & evidence sync
# =====================================================================

import os
import json
import queue
import urllib.request
import urllib.error
import cv2
import time
import threading
import platform
import re

from pathlib import Path
from datetime import datetime
from ultralytics import YOLO

if platform.system() == "Windows":
    import winsound


# =====================================================================
# 1. SYSTEM CONFIGURATION
# =====================================================================

BASE_DIR = Path(__file__).resolve().parent
API_BASE_URL = os.environ.get("SMART_INDUSTRY_API_URL", "http://127.0.0.1:8000/api/v1").rstrip("/")

# Trained model files
FIRE_MODEL_PATH = BASE_DIR / "best.pt"
PPE_MODEL_PATH = BASE_DIR / "SmartIndustry360_PPE_Best.pt"
FALL_MODEL_PATH = BASE_DIR / "SmartIndustry360_Fall_Best.pt"
PROXIMITY_MODEL_PATH = BASE_DIR / "SmartIndustry360_Proximity_Best.pt"

# Output folders
OUTPUT_DIR = BASE_DIR / "Industrial_Safety_Results"

FIRE_OUTPUT_DIR = OUTPUT_DIR / "Fire_Alerts"
PPE_OUTPUT_DIR = OUTPUT_DIR / "PPE_Violations"
FALL_OUTPUT_DIR = OUTPUT_DIR / "Fall_Alerts"
PROXIMITY_OUTPUT_DIR = OUTPUT_DIR / "Proximity_Alerts"
GENERAL_OUTPUT_DIR = OUTPUT_DIR / "Manual_Screenshots"

for folder in [
    FIRE_OUTPUT_DIR,
    PPE_OUTPUT_DIR,
    FALL_OUTPUT_DIR,
    PROXIMITY_OUTPUT_DIR,
    GENERAL_OUTPUT_DIR,
]:
    folder.mkdir(parents=True, exist_ok=True)


# Detection configuration
FIRE_CONFIDENCE = 0.30
PPE_CONFIDENCE = 0.35
FALL_CONFIDENCE = 0.35
PROXIMITY_CONFIDENCE = 0.35
PROXIMITY_GAP_RATIO = 0.08  # Normalized image-space threshold, not metres.

IMAGE_SIZE = 640

# Camera configuration
CAMERA_WIDTH = 1280
CAMERA_HEIGHT = 720
CAMERA_RETRY_DELAY = 2
CAMERA_MAX_FAIL_SECONDS = 3.0

# Alert configuration
CONFIRM_FRAMES = 2
CLEAR_FRAMES = 10
SAVE_INTERVAL = 5
DASHBOARD_SYNC_INTERVAL = 1.0

WINDOW_NAME = "SMART INDUSTRY 360 - INDUSTRIAL SAFETY MONITORING"


# =====================================================================
# 1A. NON-BLOCKING DASHBOARD SYNC BRIDGE
# =====================================================================

class DashboardBridge:
    """Pushes live YOLO11 4-model telemetry and saved evidence events to the web backend."""

    def __init__(self, api_base: str):
        self.api_base = api_base
        self._queue: queue.Queue = queue.Queue(maxsize=32)
        self._running = threading.Event()
        self._thread: threading.Thread | None = None
        self._warned_offline = False

    def _post_json(self, path: str, payload: dict):
        url = f"{self.api_base}{path}"
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=2.0):
                if self._warned_offline:
                    print("\nDashboard backend connected — live vision sync resumed.")
                    self._warned_offline = False
        except (urllib.error.URLError, TimeoutError, OSError):
            if not self._warned_offline:
                print(
                    f"\nNote: Web dashboard backend not reachable at {self.api_base}. "
                    "Continuing local monitoring; will sync automatically once backend is online."
                )
                self._warned_offline = True

    def _worker(self):
        while self._running.is_set() or not self._queue.empty():
            try:
                path, payload = self._queue.get(timeout=0.5)
                self._post_json(path, payload)
                self._queue.task_done()
            except queue.Empty:
                continue
            except Exception:
                continue

    def start(self):
        self._running.set()
        self._thread = threading.Thread(target=self._worker, daemon=True)
        self._thread.start()

    def push_status(self, payload: dict):
        try:
            self._queue.put_nowait(("/vision/status", payload))
        except queue.Full:
            # Drop oldest status snapshot when queue is full to stay real-time
            try:
                self._queue.get_nowait()
                self._queue.put_nowait(("/vision/status", payload))
            except Exception:
                pass

    def push_event(self, payload: dict):
        try:
            self._queue.put_nowait(("/vision/events", payload))
        except queue.Full:
            pass

    def stop(self):
        self._running.clear()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2)


dashboard_bridge = DashboardBridge(API_BASE_URL)


# =====================================================================
# 2. SYSTEM STARTUP
# =====================================================================

print("\n====================================================")
print("              SMART INDUSTRY 360")
print("       INTELLIGENT INDUSTRIAL SAFETY SYSTEM")
print("====================================================")


# =====================================================================
# 3. LOAD ALL FOUR TRAINED MODELS
# =====================================================================

def load_model(model_path, model_name):
    if not model_path.exists():
        raise FileNotFoundError(
            f"\n{model_name} model not found:\n"
            f"{model_path}\n"
            "Place the correct .pt file in the project folder."
        )

    print(f"\nLoading {model_name} model...")
    model = YOLO(str(model_path))
    print(f"{model_name} model loaded successfully!")
    print("Detected classes:")

    names = model.names
    if isinstance(names, dict):
        for class_id, class_name in names.items():
            print(f"  {class_id}: {class_name}")
    else:
        for class_id, class_name in enumerate(names):
            print(f"  {class_id}: {class_name}")

    return model


fire_model = load_model(FIRE_MODEL_PATH, "FIRE DETECTION")
ppe_model = load_model(PPE_MODEL_PATH, "PPE DETECTION")
fall_model = load_model(FALL_MODEL_PATH, "FALLEN-PERSON DETECTION")
proximity_model = load_model(PROXIMITY_MODEL_PATH, "WORKER-FORKLIFT DETECTION")


# =====================================================================
# 4. CLASS NAME UTILITIES
# =====================================================================

def get_class_name(model, class_id):
    names = model.names
    return str(names[class_id])


# Verify fire class
fire_class_ids = [
    class_id
    for class_id, class_name in fire_model.names.items()
    if str(class_name).strip().lower() == "fire"
]

if not fire_class_ids:
    raise ValueError(
        "The fire model does not contain a class named 'fire'. "
        "Check its trained class names."
    )

FIRE_CLASS_ID = fire_class_ids[0]
print("\nFire class ID:", FIRE_CLASS_ID)


# =====================================================================
# 4A. FALL CLASS IDENTIFICATION
# =====================================================================

def is_fall_alert_class(class_name):
    """Return True for labels that represent a fallen/lying person.

    The trained dataset labels determine what the model can recognize.
    A lying posture is treated as a possible-fall alert, not proof of injury.
    """
    name = re.sub(r"[_\s-]+", " ", str(class_name).strip().lower())
    compact = name.replace(" ", "")

    alert_labels = {
        "fall", "fallen", "falling", "fall detected",
        "person fallen", "fallen person", "person fall",
        "person falling", "lying", "person lying", "lying person"
    }

    return (
        name in alert_labels
        or compact in {label.replace(" ", "") for label in alert_labels}
        or "fallen" in compact
        or "falling" in compact
        or compact.endswith("falldetected")
    )


FALL_ALERT_CLASSES = [
    class_name
    for class_name in fall_model.names.values()
    if is_fall_alert_class(class_name)
]

print("\n========== FALL DETECTION CLASSES ==========")
for class_name in fall_model.names.values():
    status = "POSSIBLE-FALL ALERT" if is_fall_alert_class(class_name) else "posture/object class"
    print(f"{class_name}: {status}")

if not FALL_ALERT_CLASSES:
    raise ValueError(
        "The fall model has no recognized fall-related class. "
        f"Its labels are: {fall_model.names}. Check the trained dataset class names "
        "and update is_fall_alert_class() to match the actual fallen-person label."
    )

print("Fall alert classes:", FALL_ALERT_CLASSES)


# =====================================================================
# 4B. WORKER-FORKLIFT CLASS IDENTIFICATION
# =====================================================================

def normalize_label(label):
    return re.sub(r"[^a-z0-9]+", "", str(label).strip().lower())


PROXIMITY_CLASS_IDS = {}
_model_names = proximity_model.names
_model_items = _model_names.items() if isinstance(_model_names, dict) else enumerate(_model_names)

for class_id, class_name in _model_items:
    normalized = normalize_label(class_name)
    if normalized in {"person", "worker", "human"}:
        PROXIMITY_CLASS_IDS[class_id] = "PERSON"
    elif normalized in {"forklift", "forklifttruck"}:
        PROXIMITY_CLASS_IDS[class_id] = "FORKLIFT"

if not {"PERSON", "FORKLIFT"}.issubset(set(PROXIMITY_CLASS_IDS.values())):
    raise ValueError(
        "Proximity model must contain person/worker and forklift classes. "
        f"Actual labels: {_model_names}. Update PROXIMITY_CLASS_IDS mapping if needed."
    )

print("\nProximity class mapping:", PROXIMITY_CLASS_IDS)


# =====================================================================
# 5. PPE VIOLATION IDENTIFICATION
# =====================================================================

def is_ppe_violation(class_name):
    """
    Identify explicit violation classes.

    Examples:
        NO-Hardhat
        NO-Safety Vest
        NO-Mask
        NO-Gloves

    Ordinary PPE classes such as Hardhat and Safety Vest
    are not treated as violations.
    """
    name = str(class_name).strip().lower()
    normalized = re.sub(r"[_\s]+", "-", name)

    patterns = [
        r"(^|-)no(-|$)",
        r"(^|-)missing(-|$)",
        r"without",
        r"violation",
        r"unsafe",
    ]

    return any(re.search(pattern, normalized) for pattern in patterns)


PPE_VIOLATION_CLASSES = [
    class_name
    for class_name in ppe_model.names.values()
    if is_ppe_violation(class_name)
]

print("\n========== PPE VIOLATION CLASSES ==========")
if PPE_VIOLATION_CLASSES:
    for class_name in PPE_VIOLATION_CLASSES:
        print("Violation class:", class_name)
else:
    print("WARNING: No explicit PPE violation classes were identified from the model labels.")
    print("The model will still detect and display PPE objects.")


# =====================================================================
# 6. CENTRAL SOUND ALARM CONTROLLER
# =====================================================================

class SafetyAlarm:

    def __init__(self):
        self.active = threading.Event()
        self.thread = None
        self.lock = threading.Lock()

    def alarm_loop(self):
        while self.active.is_set():
            try:
                if platform.system() == "Windows":
                    winsound.Beep(1300, 400)
                    if not self.active.is_set():
                        break
                    time.sleep(0.15)
                else:
                    print("\a", end="", flush=True)
                    time.sleep(0.8)
            except Exception as error:
                print("Sound alert error:", error)
                break

    def start(self):
        with self.lock:
            if self.active.is_set():
                return
            self.active.set()
            print("\n!!! INDUSTRIAL SAFETY ALERT ACTIVATED !!!")
            self.thread = threading.Thread(target=self.alarm_loop, daemon=True)
            self.thread.start()

    def stop(self):
        with self.lock:
            if not self.active.is_set():
                return
            self.active.clear()
            print("\nSafety alarm deactivated.")
            thread = self.thread

        if thread and thread.is_alive():
            thread.join(timeout=1)


alarm = SafetyAlarm()


# =====================================================================
# 7. CONTINUOUS CAMERA STREAM
# =====================================================================

class CameraStream:

    def __init__(self):
        self.camera = None
        self.frame = None
        self.lock = threading.Lock()
        self.running = threading.Event()
        self.thread = None
        self.connected = False

    def _backends(self):
        if platform.system() == "Windows":
            return [cv2.CAP_DSHOW, cv2.CAP_MSMF, cv2.CAP_ANY]
        return [cv2.CAP_ANY]

    def _open(self):
        print("\nSearching for laptop camera...")
        for backend in self._backends():
            for index in range(4):
                camera = cv2.VideoCapture(index, backend)
                if not camera.isOpened():
                    camera.release()
                    continue

                camera.set(cv2.CAP_PROP_FRAME_WIDTH, CAMERA_WIDTH)
                camera.set(cv2.CAP_PROP_FRAME_HEIGHT, CAMERA_HEIGHT)
                camera.set(cv2.CAP_PROP_BUFFERSIZE, 1)

                good_frame = False
                for _ in range(30):
                    success, frame = camera.read()
                    if success and frame is not None:
                        good_frame = True
                        break
                    time.sleep(0.05)

                if good_frame:
                    print(f"Camera connected: index {index}")
                    return camera

                camera.release()

        return None

    def _reader_loop(self):
        last_good_frame_time = time.time()

        while self.running.is_set():
            if self.camera is None or not self.camera.isOpened():
                self.connected = False
                self.camera = self._open()
                if self.camera is None:
                    print(f"Camera unavailable. Retrying in {CAMERA_RETRY_DELAY} seconds...")
                    time.sleep(CAMERA_RETRY_DELAY)
                    continue
                self.connected = True
                last_good_frame_time = time.time()

            success, frame = self.camera.read()
            if success and frame is not None:
                with self.lock:
                    self.frame = frame
                last_good_frame_time = time.time()
                self.connected = True
            else:
                if time.time() - last_good_frame_time > CAMERA_MAX_FAIL_SECONDS:
                    print("Camera disconnected. Reconnecting...")
                    self.camera.release()
                    self.camera = None
                    self.connected = False
                    with self.lock:
                        self.frame = None
                else:
                    time.sleep(0.01)

        if self.camera is not None:
            self.camera.release()
            self.camera = None

    def start(self):
        self.running.set()
        self.thread = threading.Thread(target=self._reader_loop, daemon=True)
        self.thread.start()

    def read(self):
        with self.lock:
            if self.frame is None:
                return None
            return self.frame.copy()

    def stop(self):
        self.running.clear()
        if self.thread and self.thread.is_alive():
            self.thread.join(timeout=4)


# =====================================================================
# 8. FIRE DETECTION
# =====================================================================

def detect_fire(frame):
    results = fire_model.predict(
        source=frame,
        conf=FIRE_CONFIDENCE,
        imgsz=IMAGE_SIZE,
        verbose=False,
    )
    result = results[0]
    annotated = frame.copy()
    detected = False
    highest_confidence = 0.0

    if result.boxes is not None:
        for box in result.boxes:
            class_id = int(box.cls[0])
            confidence = float(box.conf[0])
            if class_id != FIRE_CLASS_ID:
                continue

            detected = True
            highest_confidence = max(highest_confidence, confidence)

            x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
            height, width = annotated.shape[:2]
            x1 = max(0, min(x1, width - 1))
            x2 = max(0, min(x2, width - 1))
            y1 = max(0, min(y1, height - 1))
            y2 = max(0, min(y2, height - 1))

            color = (0, 0, 255)
            cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 3)
            label = f"FIRE: {confidence * 100:.1f}%"
            cv2.putText(
                annotated, label, (x1, max(25, y1 - 10)),
                cv2.FONT_HERSHEY_SIMPLEX, 0.7, color, 2
            )

    return annotated, detected, highest_confidence


# =====================================================================
# 9. PPE DETECTION
# =====================================================================

def detect_ppe(frame):
    results = ppe_model.predict(
        source=frame,
        conf=PPE_CONFIDENCE,
        imgsz=IMAGE_SIZE,
        verbose=False,
    )
    result = results[0]
    annotated = frame.copy()
    violation_detected = False
    detections = []

    if result.boxes is not None:
        for box in result.boxes:
            class_id = int(box.cls[0])
            confidence = float(box.conf[0])
            class_name = get_class_name(ppe_model, class_id)
            violation = is_ppe_violation(class_name)

            if violation:
                violation_detected = True

            x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
            height, width = annotated.shape[:2]
            x1 = max(0, min(x1, width - 1))
            x2 = max(0, min(x2, width - 1))
            y1 = max(0, min(y1, height - 1))
            y2 = max(0, min(y2, height - 1))

            color = (0, 0, 255) if violation else (0, 220, 0)
            cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 2)
            label = f"{class_name}: {confidence * 100:.1f}%"
            if violation:
                label = "PPE ALERT: " + label

            cv2.putText(
                annotated, label, (x1, max(20, y1 - 8)),
                cv2.FONT_HERSHEY_SIMPLEX, 0.55, color, 2
            )

            detections.append({
                "class": class_name,
                "confidence": confidence,
                "violation": violation,
            })

    return annotated, violation_detected, detections


# =====================================================================
# 10. FALLEN-PERSON DETECTION
# =====================================================================

def detect_fall(frame):
    results = fall_model.predict(
        source=frame,
        conf=FALL_CONFIDENCE,
        imgsz=IMAGE_SIZE,
        verbose=False,
    )
    result = results[0]
    annotated = frame.copy()
    fall_detected = False
    highest_confidence = 0.0
    detections = []

    if result.boxes is not None:
        for box in result.boxes:
            class_id = int(box.cls[0])
            confidence = float(box.conf[0])
            class_name = get_class_name(fall_model, class_id)
            is_alert = is_fall_alert_class(class_name)

            if is_alert:
                fall_detected = True
                highest_confidence = max(highest_confidence, confidence)

            x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
            height, width = annotated.shape[:2]
            x1 = max(0, min(x1, width - 1))
            x2 = max(0, min(x2, width - 1))
            y1 = max(0, min(y1, height - 1))
            y2 = max(0, min(y2, height - 1))

            # Red for fall-related labels; yellow for other posture classes.
            color = (0, 0, 255) if is_alert else (0, 220, 255)
            label_prefix = "POSSIBLE FALL" if is_alert else "POSTURE"
            label = f"{label_prefix}: {class_name} {confidence * 100:.1f}%"

            cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 3 if is_alert else 2)
            cv2.putText(
                annotated, label, (x1, max(22, y1 - 8)),
                cv2.FONT_HERSHEY_SIMPLEX, 0.55, color, 2
            )

            detections.append({
                "class": class_name,
                "confidence": confidence,
                "possible_fall": is_alert,
            })

    return annotated, fall_detected, highest_confidence, detections


# =====================================================================
# 10A. WORKER-FORKLIFT PROXIMITY DETECTION
# =====================================================================

def detect_proximity(frame):
    """Detect workers/forklifts and estimate their image-space bounding-box gap.

    This is a visual proximity heuristic, not calibrated physical distance.
    Camera perspective, angle and object scale affect the result.
    """
    result = proximity_model.predict(
        source=frame, conf=PROXIMITY_CONFIDENCE,
        imgsz=IMAGE_SIZE, verbose=False
    )[0]

    annotated = frame.copy()
    height, width = annotated.shape[:2]
    diagonal = max(1.0, (width * width + height * height) ** 0.5)
    objects, detections = [], []

    if result.boxes is not None:
        for box in result.boxes:
            class_id = int(box.cls[0])
            role = PROXIMITY_CLASS_IDS.get(class_id)
            if role is None:
                continue
            confidence = float(box.conf[0])
            x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
            x1, x2 = max(0, min(x1, width - 1)), max(0, min(x2, width - 1))
            y1, y2 = max(0, min(y1, height - 1)), max(0, min(y2, height - 1))
            objects.append({"role": role, "box": (x1, y1, x2, y2), "confidence": confidence})

    people = [obj for obj in objects if obj["role"] == "PERSON"]
    forklifts = [obj for obj in objects if obj["role"] == "FORKLIFT"]
    risk_pairs, closest_gap_ratio = [], None

    for person in people:
        px1, py1, px2, py2 = person["box"]
        for forklift in forklifts:
            fx1, fy1, fx2, fy2 = forklift["box"]
            dx = max(fx1 - px2, px1 - fx2, 0)
            dy = max(fy1 - py2, py1 - fy2, 0)
            gap_ratio = ((dx * dx + dy * dy) ** 0.5) / diagonal
            if closest_gap_ratio is None or gap_ratio < closest_gap_ratio:
                closest_gap_ratio = gap_ratio
            if gap_ratio <= PROXIMITY_GAP_RATIO:
                risk_pairs.append((person, forklift))

    risky_object_ids = {id(obj) for pair in risk_pairs for obj in pair}

    for obj in objects:
        x1, y1, x2, y2 = obj["box"]
        risky = id(obj) in risky_object_ids
        color = (0, 0, 255) if risky else (255, 180, 0)
        cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 3 if risky else 2)
        cv2.putText(
            annotated, f"{obj['role']}: {obj['confidence'] * 100:.1f}%",
            (x1, max(22, y1 - 8)), cv2.FONT_HERSHEY_SIMPLEX,
            0.55, color, 2
        )
        detections.append({
            "class": obj["role"],
            "confidence": obj["confidence"],
            "proximity_warning": risky,
        })

    for person, forklift in risk_pairs:
        px1, py1, px2, py2 = person["box"]
        fx1, fy1, fx2, fy2 = forklift["box"]
        pc = ((px1 + px2) // 2, (py1 + py2) // 2)
        fc = ((fx1 + fx2) // 2, (fy1 + fy2) // 2)
        cv2.line(annotated, pc, fc, (0, 0, 255), 2)

    warning = bool(risk_pairs)
    if warning:
        cv2.putText(
            annotated, "WORKER-FORKLIFT PROXIMITY WARNING",
            (20, height - 45), cv2.FONT_HERSHEY_SIMPLEX,
            0.7, (0, 0, 255), 2
        )

    return annotated, warning, detections, closest_gap_ratio


# =====================================================================
# 11. SYSTEM STATUS PANEL
# =====================================================================

def draw_status_panel(
    frame,
    fire_active,
    ppe_active,
    fall_active,
    proximity_active,
    fire_confidence,
    fall_confidence,
    fps,
    detection_count,
):
    height, width = frame.shape[:2]
    panel_width = min(650, width - 20)
    panel_height = min(255, height - 20)

    roi = frame[10:10 + panel_height, 10:10 + panel_width]
    overlay = roi.copy()
    cv2.rectangle(overlay, (0, 0), (roi.shape[1] - 1, roi.shape[0] - 1), (20, 20, 20), -1)
    cv2.addWeighted(overlay, 0.82, roi, 0.18, 0, roi)

    cv2.putText(frame, "SMART INDUSTRY 360", (25, 42), cv2.FONT_HERSHEY_SIMPLEX, 0.85, (255, 255, 255), 2)

    fire_status = "FIRE: DETECTED" if fire_active else "FIRE: NORMAL"
    fire_color = (0, 0, 255) if fire_active else (0, 220, 0)
    cv2.putText(frame, fire_status, (25, 80), cv2.FONT_HERSHEY_SIMPLEX, 0.58, fire_color, 2)

    ppe_status = "PPE: VIOLATION" if ppe_active else "PPE: NO VIOLATION CLASS DETECTED"
    ppe_color = (0, 0, 255) if ppe_active else (0, 220, 0)
    cv2.putText(frame, ppe_status, (25, 112), cv2.FONT_HERSHEY_SIMPLEX, 0.52, ppe_color, 2)

    fall_status = "FALL: POSSIBLE FALL DETECTED" if fall_active else "FALL: NORMAL"
    fall_color = (0, 0, 255) if fall_active else (0, 220, 0)
    cv2.putText(frame, fall_status, (25, 143), cv2.FONT_HERSHEY_SIMPLEX, 0.52, fall_color, 2)

    cv2.putText(
        frame,
        f"Fire: {fire_confidence * 100:.1f}% | Fall: {fall_confidence * 100:.1f}%",
        (25, 174), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (255, 255, 255), 1,
    )

    proximity_status = (
        "PROXIMITY: WORKER-FORKLIFT RISK"
        if proximity_active else "PROXIMITY: NO VISUAL RISK"
    )
    proximity_color = (0, 0, 255) if proximity_active else (0, 220, 0)
    cv2.putText(frame, proximity_status, (25, 199), cv2.FONT_HERSHEY_SIMPLEX, 0.48, proximity_color, 2)

    sound_status = "ON" if alarm.active.is_set() else "OFF"
    cv2.putText(
        frame,
        f"Alarm: {sound_status} | FPS: {fps:.1f} | Objects: {detection_count}",
        (25, 230), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1,
    )

    timestamp = datetime.now().strftime("%d-%m-%Y %H:%M:%S")
    cv2.putText(frame, timestamp, (15, height - 15), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 255), 1)

    return frame


# =====================================================================
# 12. AUTOMATIC EVENT IMAGE SAVING + DASHBOARD EVENT DISPATCH
# =====================================================================

def save_event_image(
    frame,
    event_type,
    confidence=0.0,
    detections=None,
    gap_ratio=None,
    alarm_triggered=False,
):
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

    folder_map = {
        "FIRE": FIRE_OUTPUT_DIR,
        "PPE": PPE_OUTPUT_DIR,
        "FALL": FALL_OUTPUT_DIR,
        "PROXIMITY": PROXIMITY_OUTPUT_DIR,
        "MANUAL": GENERAL_OUTPUT_DIR,
    }
    if event_type not in folder_map:
        raise ValueError(f"Unknown event type: {event_type}")

    folder = folder_map[event_type]
    prefix = "Manual" if event_type == "MANUAL" else event_type
    filename = f"{prefix}_{timestamp}.jpg"
    image_path = folder / filename

    success = cv2.imwrite(str(image_path), frame)
    if success:
        print(f"\n{event_type} evidence saved: {image_path}")
        dashboard_bridge.push_event({
            "plant_id": 1,
            "event_type": event_type,
            "confidence": float(confidence),
            "gap_ratio": float(gap_ratio) if gap_ratio is not None else None,
            "detections": detections or [],
            "image_filename": filename,
            "image_folder": folder.name,
            "alarm_triggered": alarm_triggered,
            "create_incident": event_type != "MANUAL",
        })

    return image_path


# =====================================================================
# 13. WAITING SCREEN
# =====================================================================

def waiting_screen():
    import numpy as np

    screen = np.zeros((480, 854, 3), dtype=np.uint8)
    cv2.putText(screen, "SMART INDUSTRY 360", (230, 180), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (255, 255, 255), 2)
    cv2.putText(screen, "Connecting to camera...", (245, 245), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 220, 255), 2)
    cv2.putText(screen, "Press Q to quit", (340, 300), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (180, 180, 180), 1)
    return screen


# =====================================================================
# 14. INTEGRATED REAL-TIME MONITORING
# =====================================================================

def start_monitoring():
    dashboard_bridge.start()
    camera_stream = CameraStream()
    camera_stream.start()

    fps = 0.0
    previous_time = time.time()

    fire_counter = 0
    ppe_counter = 0
    fall_counter = 0
    proximity_counter = 0

    fire_clear_counter = 0
    ppe_clear_counter = 0
    fall_clear_counter = 0
    proximity_clear_counter = 0

    confirmed_fire = False
    confirmed_ppe_violation = False
    confirmed_fall = False
    confirmed_proximity = False

    last_fire_confidence = 0.0
    last_fall_confidence = 0.0

    last_fire_save = 0.0
    last_ppe_save = 0.0
    last_fall_save = 0.0
    last_proximity_save = 0.0
    last_dashboard_sync = 0.0

    print("\n====================================================")
    print("       INTEGRATED INDUSTRIAL SAFETY MONITORING")
    print("====================================================")
    print("\nFIRE MODEL      : ACTIVE")
    print("PPE MODEL       : ACTIVE")
    print("FALL MODEL      : ACTIVE")
    print("PROXIMITY MODEL : ACTIVE")
    print("CAMERA          : CONTINUOUS MONITORING")
    print("SOUND ALARM     : ENABLED")
    print(f"DASHBOARD SYNC  : {API_BASE_URL}/vision/status")
    print("\nCONTROLS:")
    print("Q : Switch OFF monitoring")
    print("S : Save current screenshot")
    print("\nCamera will remain active until you press Q.")

    try:
        while True:
            frame = camera_stream.read()

            if frame is None:
                current_time = time.time()
                if current_time - last_dashboard_sync >= DASHBOARD_SYNC_INTERVAL:
                    dashboard_bridge.push_status({
                        "plant_id": 1,
                        "camera_connected": False,
                        "alarm_active": alarm.active.is_set(),
                        "fps": 0.0,
                        "detection_count": 0,
                        "fire_active": False,
                        "fire_confidence": 0.0,
                        "ppe_violation_active": False,
                        "ppe_detections": [],
                        "fall_active": False,
                        "fall_confidence": 0.0,
                        "fall_detections": [],
                        "proximity_active": False,
                        "closest_gap_ratio": None,
                        "proximity_detections": [],
                    })
                    last_dashboard_sync = current_time

                cv2.imshow(WINDOW_NAME, waiting_screen())
                key = cv2.waitKey(100) & 0xFF
                if key == ord("q"):
                    break
                continue

            # -------------------------------------------------
            # RUN ALL 4 YOLO11 MODELS
            # -------------------------------------------------
            fire_frame, fire_detected, fire_confidence = detect_fire(frame)
            ppe_frame, ppe_detected, ppe_detections = detect_ppe(fire_frame)
            fall_frame, fall_detected, fall_confidence, fall_detections = detect_fall(ppe_frame)
            final_frame, proximity_detected, proximity_detections, proximity_gap = detect_proximity(fall_frame)

            # -------------------------------------------------
            # FIRE CONFIRMATION
            # -------------------------------------------------
            if fire_detected:
                fire_counter += 1
                fire_clear_counter = 0
                last_fire_confidence = fire_confidence
            else:
                fire_counter = 0
                if confirmed_fire:
                    fire_clear_counter += 1

            if fire_counter >= CONFIRM_FRAMES:
                if not confirmed_fire:
                    print("\n!!! FIRE EMERGENCY CONFIRMED !!!")
                confirmed_fire = True

            if fire_clear_counter >= CLEAR_FRAMES:
                confirmed_fire = False
                fire_clear_counter = 0
                last_fire_confidence = 0.0
                print("\nFire condition cleared.")

            # -------------------------------------------------
            # PPE VIOLATION CONFIRMATION
            # -------------------------------------------------
            if ppe_detected:
                ppe_counter += 1
                ppe_clear_counter = 0
            else:
                ppe_counter = 0
                if confirmed_ppe_violation:
                    ppe_clear_counter += 1

            if ppe_counter >= CONFIRM_FRAMES:
                if not confirmed_ppe_violation:
                    print("\n!!! PPE VIOLATION CONFIRMED !!!")
                confirmed_ppe_violation = True

            if ppe_clear_counter >= CLEAR_FRAMES:
                confirmed_ppe_violation = False
                ppe_clear_counter = 0
                print("\nPPE violation cleared.")

            # -------------------------------------------------
            # FALL CONFIRMATION
            # -------------------------------------------------
            if fall_detected:
                fall_counter += 1
                fall_clear_counter = 0
                last_fall_confidence = fall_confidence
            else:
                fall_counter = 0
                if confirmed_fall:
                    fall_clear_counter += 1

            if fall_counter >= CONFIRM_FRAMES:
                if not confirmed_fall:
                    print("\n!!! POSSIBLE FALL DETECTED - CHECK WORKER !!!")
                confirmed_fall = True

            if fall_clear_counter >= CLEAR_FRAMES:
                confirmed_fall = False
                fall_clear_counter = 0
                last_fall_confidence = 0.0
                print("\nPossible fall condition cleared.")

            # -------------------------------------------------
            # WORKER-FORKLIFT PROXIMITY CONFIRMATION
            # -------------------------------------------------
            if proximity_detected:
                proximity_counter += 1
                proximity_clear_counter = 0
            else:
                proximity_counter = 0
                if confirmed_proximity:
                    proximity_clear_counter += 1

            if proximity_counter >= CONFIRM_FRAMES:
                if not confirmed_proximity:
                    print("\n!!! WORKER-FORKLIFT PROXIMITY WARNING !!!")
                confirmed_proximity = True

            if proximity_clear_counter >= CLEAR_FRAMES:
                confirmed_proximity = False
                proximity_clear_counter = 0
                print("\nWorker-forklift proximity warning cleared.")

            # -------------------------------------------------
            # CENTRAL SOUND ALARM
            # -------------------------------------------------
            alert_active = (
                confirmed_fire
                or confirmed_ppe_violation
                or confirmed_fall
                or confirmed_proximity
            )
            if alert_active:
                alarm.start()
            else:
                alarm.stop()

            # -------------------------------------------------
            # FPS CALCULATION
            # -------------------------------------------------
            current_time = time.time()
            elapsed = current_time - previous_time
            if elapsed > 0:
                current_fps = 1.0 / elapsed
                fps = current_fps if fps == 0 else (0.8 * fps + 0.2 * current_fps)
            previous_time = current_time

            # -------------------------------------------------
            # STATUS PANEL
            # -------------------------------------------------
            detection_count = (
                len(ppe_detections)
                + len(fall_detections)
                + len(proximity_detections)
                + int(fire_detected)
            )

            final_frame = draw_status_panel(
                final_frame,
                confirmed_fire,
                confirmed_ppe_violation,
                confirmed_fall,
                confirmed_proximity,
                last_fire_confidence,
                last_fall_confidence,
                fps,
                detection_count,
            )

            # -------------------------------------------------
            # LIVE WEB DASHBOARD TELEMETRY SYNC
            # -------------------------------------------------
            if current_time - last_dashboard_sync >= DASHBOARD_SYNC_INTERVAL:
                dashboard_bridge.push_status({
                    "plant_id": 1,
                    "camera_connected": True,
                    "alarm_active": alarm.active.is_set(),
                    "fps": round(fps, 1),
                    "detection_count": detection_count,
                    "fire_active": confirmed_fire,
                    "fire_confidence": round(last_fire_confidence, 4),
                    "ppe_violation_active": confirmed_ppe_violation,
                    "ppe_detections": ppe_detections,
                    "fall_active": confirmed_fall,
                    "fall_confidence": round(last_fall_confidence, 4),
                    "fall_detections": fall_detections,
                    "proximity_active": confirmed_proximity,
                    "closest_gap_ratio": round(proximity_gap, 4) if proximity_gap is not None else None,
                    "proximity_detections": proximity_detections,
                })
                last_dashboard_sync = current_time

            # -------------------------------------------------
            # AUTOMATIC EVIDENCE SAVING
            # -------------------------------------------------
            if confirmed_fire and fire_detected and (current_time - last_fire_save >= SAVE_INTERVAL):
                save_event_image(
                    final_frame,
                    "FIRE",
                    confidence=last_fire_confidence,
                    alarm_triggered=alarm.active.is_set(),
                )
                last_fire_save = current_time

            if confirmed_ppe_violation and ppe_detected and (current_time - last_ppe_save >= SAVE_INTERVAL):
                top_ppe_conf = max((d["confidence"] for d in ppe_detections if d.get("violation")), default=0.0)
                save_event_image(
                    final_frame,
                    "PPE",
                    confidence=top_ppe_conf,
                    detections=ppe_detections,
                    alarm_triggered=alarm.active.is_set(),
                )
                last_ppe_save = current_time

            if confirmed_fall and fall_detected and (current_time - last_fall_save >= SAVE_INTERVAL):
                save_event_image(
                    final_frame,
                    "FALL",
                    confidence=last_fall_confidence,
                    detections=fall_detections,
                    alarm_triggered=alarm.active.is_set(),
                )
                last_fall_save = current_time

            if confirmed_proximity and proximity_detected and (current_time - last_proximity_save >= SAVE_INTERVAL):
                top_prox_conf = max((d["confidence"] for d in proximity_detections if d.get("proximity_warning")), default=0.0)
                save_event_image(
                    final_frame,
                    "PROXIMITY",
                    confidence=top_prox_conf,
                    detections=proximity_detections,
                    gap_ratio=proximity_gap,
                    alarm_triggered=alarm.active.is_set(),
                )
                last_proximity_save = current_time

            # -------------------------------------------------
            # DISPLAY & CONTROLS
            # -------------------------------------------------
            cv2.imshow(WINDOW_NAME, final_frame)
            key = cv2.waitKey(1) & 0xFF

            if key == ord("q"):
                print("\nManual shutdown requested.")
                break
            elif key == ord("s"):
                save_event_image(
                    final_frame,
                    "MANUAL",
                    confidence=1.0,
                    alarm_triggered=alarm.active.is_set(),
                )

    finally:
        alarm.stop()
        camera_stream.stop()
        dashboard_bridge.stop()
        cv2.destroyAllWindows()

        print("\n====================================================")
        print("SMART INDUSTRY 360 MONITORING STOPPED")
        print("Camera released successfully.")
        print("All output images are stored in:")
        print(OUTPUT_DIR)
        print("====================================================")


# =====================================================================
# 15. RUN APPLICATION
# =====================================================================

if __name__ == "__main__":
    try:
        start_monitoring()
    except KeyboardInterrupt:
        print("\nApplication interrupted.")
    except Exception as error:
        print("\nAPPLICATION ERROR:")
        print(error)
    finally:
        alarm.stop()
        dashboard_bridge.stop()
        cv2.destroyAllWindows()
