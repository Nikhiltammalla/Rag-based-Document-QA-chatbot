import uvicorn
import os

if __name__ == "__main__":
    print("Starting Document QA Chatbot Server...")
    # Get port from environment or default to 8000
    port = int(os.environ.get("PORT", 8000))
    # Run the server
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
