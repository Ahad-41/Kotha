FROM python:3.11-slim

WORKDIR /app

# libsndfile1 for soundfile, libgomp1 for onnxruntime's CPU thread pool.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libsndfile1 libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Pre-download models at build time so the container needs no internet at runtime.
RUN dpdfnet download baseline \
    && dpdfnet download dpdfnet2 \
    && dpdfnet download dpdfnet4 \
    && python -c "from faster_whisper import WhisperModel; WhisperModel('base', device='cpu', compute_type='int8')"


COPY app ./app

EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
