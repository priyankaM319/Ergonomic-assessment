# Ergonomic Assessment Web App (RULA + REBA)

A browser-based ergonomic application with:
- Home screen with two buttons: **RULA Analysis** and **REBA Analysis**.
- Live webcam feed.
- MediaPipe Pose landmarks.
- Recording timer (15/30/60s).
- Auto scoring for selected method.
- Downloadable HTML report.

## Run locally

```bash
python3 -m http.server 8000
```

Open: `http://localhost:8000`

> Note: Camera access requires browser permission and usually HTTPS in production.
