# DocuMind QA - Document QA Chatbot

A production-ready, containerizable Document QA Chatbot application built using **FastAPI** for the backend and a **premium, responsive Dashboard interface** (HTML/CSS/JS) for the frontend.

It comes preloaded with the Quality Assurance Manual for Meridian Precision Components, Inc. (`QA-Document.pdf`) as the default document and supports uploading any additional PDF documents.

## Key Features

- **Local Parser & Hybrid Search Index**: Parses PDFs into pages and creates overlapping text chunks. Implements a lightweight in-memory TF-IDF / BM25 keyword matching engine built from scratch in pure Python (no scikit-learn dependency required).
- **RAG Integration**: Leverages Google Gemini API (`gemini-2.5-flash`) to synthesize detailed, professional answers cited directly from the PDF contents.
- **Search-Only Fallback Mode**: If no API Key is configured, the chatbot falls back to "Search Only" mode, returning matching document snippets and their page numbers directly.
- **Side-by-Side Source Inspector**: Users can click "Inspect Source" on citation cards to view the exact parsed source passages alongside their chat thread in a slide-out drawer.
- **Dynamic PDF Upload**: Supports drag-and-drop or browsing to upload new PDFs, parsing them on-the-fly and adding them to the workspace.

---

## Getting Started

### 1. Installation

Ensure you have Python 3.8+ installed (tested on 3.12.4).

Install dependencies:
```bash
pip install -r requirements.txt
```

### 2. Running Locally

Start the server using the helper script:
```bash
python run.py
```
This runs the FastAPI server at `http://localhost:8000` with hot reload enabled.

Open `http://localhost:8000` in your web browser.

### 3. Usage

1. **AI Answers Configuration**: Get a free API Key from [Google AI Studio](https://aistudio.google.com/) and paste it into the **Gemini API Key** card in the left sidebar. Alternatively, set a `GEMINI_API_KEY` environmental variable before starting the server:
   ```powershell
   $env:GEMINI_API_KEY="your-api-key"
   python run.py
   ```
2. **Chatting**: Select a document in the sidebar (the default manual is preselected). Ask questions in the bottom input bar.
3. **Inspecting Sources**: Click the dropdown at the bottom of any AI answer to see matching passages. Click "Inspect Source" to open the slide-out drawer.
4. **Custom Upload**: Drag and drop any custom PDF into the upload zone to test other files!

---

## Deployment

The workspace contains a `Dockerfile` for easy deployment to container hosting platforms (Render, Railway, Fly.io, AWS, etc.).

### Build Docker Image
```bash
docker build -t documind-qa .
```

### Run Docker Container
```bash
docker run -p 8000:8000 -e GEMINI_API_KEY="your-api-key" documind-qa
```
The application will be accessible at `http://localhost:8000`.
