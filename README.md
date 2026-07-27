# DocuMind QA - Document QA Chatbot

A production-ready, containerizable Document QA Chatbot application built using **FastAPI** for the backend and a **premium, responsive Dashboard interface** (HTML/CSS/JS) for the frontend.

It comes preloaded with the Quality Assurance Manual for Meridian Precision Components, Inc. (`QA-Document.pdf`) as the default document and supports uploading any additional PDF documents.

## Key Features

- **Local Parser & Hybrid Search Index**: Parses PDFs into pages and creates overlapping text chunks. Implements a lightweight in-memory TF-IDF / BM25 keyword matching engine built from scratch in pure Python (no scikit-learn dependency required).
- **RAG Integration**: Leverages Google Gemini API (`gemini-2.5-flash`) to synthesize detailed, professional answers cited directly from the PDF contents.
- **Pre-Loaded API Key Support**: Supports server-side `GEMINI_API_KEY` configuration via `.env` or environment variables so deployed users don't need to manually enter an API key.
- **Search-Only Fallback Mode**: If no API Key is configured, the chatbot falls back to "Search Only" mode, returning matching document snippets and their page numbers directly.
- **Side-by-Side Source Inspector**: Users can click "Inspect Source" on citation cards to view the exact parsed source passages alongside their chat thread in a slide-out drawer.
- **Dynamic PDF Upload**: Supports drag-and-drop or browsing to upload new PDFs, parsing them on-the-fly and adding them to the workspace.

---

## Pre-Loading Your API Key

To run or deploy the app with your Gemini API Key pre-loaded:

1. Create or edit the `.env` file in the root directory:
   ```env
   GEMINI_API_KEY=AIzaSyYourActualGeminiApiKeyHere
   PORT=8000
   ```
2. When the server launches, it automatically loads `.env`. The UI will display **Gemini AI Active (Server Key)** and users won't need to enter a key manually.

---

## Running Locally

### 1. Installation

Ensure you have Python 3.8+ installed (tested on 3.12.4).

Install dependencies:
```bash
pip install -r requirements.txt
```

### 2. Start the Server

```bash
python run.py
```
This runs the FastAPI server at `http://localhost:8000`.

---

## Deployment Options

### Option 1: Render (Recommended for Free/Easy Web Hosting)

1. Push your code to GitHub (ensure `.env` is in `.gitignore`).
2. Log into [Render](https://render.com/) and click **New > Web Service**.
3. Connect your repository.
4. Set the following settings:
   - **Environment**: `Python 3`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `python run.py` or `uvicorn main:app --host 0.0.0.0 --port $PORT`
5. Under **Environment Variables**, add:
   - `GEMINI_API_KEY` = `your-actual-gemini-api-key`
6. Click **Deploy Web Service**.

### Option 2: Docker Container (Local / Cloud Servers / AWS / GCP)

1. **Build Docker Image**:
   ```bash
   docker build -t documind-qa .
   ```

2. **Run Docker Container with Pre-Loaded API Key**:
   ```bash
   docker run -d -p 8000:8000 -e GEMINI_API_KEY="your-actual-api-key" documind-qa
   ```
   Or mount your `.env` file:
   ```bash
   docker run -d -p 8000:8000 --env-file .env documind-qa
   ```

### Option 3: Railway / Fly.io / HuggingFace Spaces

- Set the build step to standard Python / Docker.
- Define `GEMINI_API_KEY` in the platform's **Environment Variables** / **Secrets** section.

---

## Verification & Usage

1. Open the app URL in your browser.
2. The sidebar status will show **Gemini AI Active (Server Key)**.
3. Select a document and start asking questions!
