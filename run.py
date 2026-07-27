import uvicorn
import os

if __name__ == "__main__":
    print("Starting Document QA Chatbot Server...")
    # Get port from environment or default to 8000
    port = int(os.environ.get("PORT", 8000))
    # Disable reload in production environment (e.g. Railway, Docker)
    is_debug = os.environ.get("ENVIRONMENT", "production").lower() == "development"
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=is_debug)

