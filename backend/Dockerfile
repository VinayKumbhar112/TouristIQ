FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    TOURISTIQ_STATE_DB=/var/lib/touristiq/tourist_state.db \
    TOURISTIQ_INCIDENT_STORE=sqlite \
    TOURISTIQ_INCIDENT_DB=/var/lib/touristiq/incidents.db

WORKDIR /app
COPY pyproject.toml uv.lock ./
COPY app ./app
RUN pip install --no-cache-dir --upgrade pip && pip install --no-cache-dir .

RUN useradd --create-home --uid 10001 touristiq \
    && mkdir -p /var/lib/touristiq \
    && chown -R touristiq:touristiq /app /var/lib/touristiq
USER touristiq

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/ready', timeout=3)"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
