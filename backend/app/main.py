from fastapi import FastAPI

app = FastAPI(
    title="DataFlow API",
    description="Backend for the DataFlow self-service data engineering platform",
    version="0.1.0",
)


@app.get("/")
def root():
    return {"message": "DataFlow API is running"}


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "dataflow-api"}