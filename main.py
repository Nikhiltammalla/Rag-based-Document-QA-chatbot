import os
import re
import uuid
import math
import json
import logging
from typing import List, Dict, Any, Optional
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel
import pypdf
import google.generativeai as genai
from dotenv import load_dotenv

# Load environment variables from .env file if present
load_dotenv()

# Setup logging

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Document QA Chatbot API",
    description="RAG-based Document QA Chatbot powered by FastAPI and Google Gemini API",
    version="1.0.0"
)

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Directories
WORKSPACE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(WORKSPACE_DIR, "data")
UPLOADS_DIR = os.path.join(WORKSPACE_DIR, "uploads")

os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(UPLOADS_DIR, exist_ok=True)

# In-memory document storage loaded from disk on startup
# Structure: { doc_id: { "name": str, "chunks": [ { "id": str, "text": str, "page": int } ] } }
DOCUMENTS_INDEX: Dict[str, Dict[str, Any]] = {}

# Global search indexes mapping doc_id -> SimpleSearchIndex
SEARCH_INDEXES: Dict[str, Any] = {}

# Local Search Helper Functions
def tokenize(text: str) -> List[str]:
    """Helper to lowercase and extract words from text."""
    return re.findall(r'\w+', text.lower())

class SimpleSearchIndex:
    """A lightweight in-memory TF-IDF retriever built from scratch in pure Python."""
    def __init__(self, chunks: List[Dict[str, Any]]):
        self.chunks = chunks
        self.num_docs = len(chunks)
        self.df = Counter = {}
        self.chunk_tokens = []
        
        # Calculate Document Frequencies (DF)
        for chunk in chunks:
            tokens = set(tokenize(chunk["text"]))
            self.chunk_tokens.append(tokenize(chunk["text"]))
            for t in tokens:
                self.df[t] = self.df.get(t, 0) + 1

    def search(self, query: str, top_k: int = 4) -> List[Dict[str, Any]]:
        query_tokens = tokenize(query)
        if not query_tokens or self.num_docs == 0:
            return self.chunks[:top_k]
            
        scores = []
        for idx, chunk in enumerate(self.chunks):
            score = 0.0
            tokens = self.chunk_tokens[idx]
            
            # Simple TF counter
            tf_counter = {}
            for t in tokens:
                tf_counter[t] = tf_counter.get(t, 0) + 1
            doc_len = len(tokens) or 1
            
            for qt in query_tokens:
                if qt in tf_counter:
                    # TF = token occurrences in doc / total tokens in doc
                    tf = tf_counter[qt] / doc_len
                    # IDF = log(1 + N / (1 + df))
                    idf = math.log(1 + self.num_docs / (1 + self.df.get(qt, 0)))
                    score += tf * idf
            
            # Boost score for exact match of query strings or phrases
            query_phrase = query.lower().strip()
            if query_phrase in chunk["text"].lower():
                score += 0.4
                
            scores.append((score, chunk))
            
        # Sort by score descending
        scores.sort(key=lambda x: x[0], reverse=True)
        
        # Filter for non-zero scores or fallback to token overlap if none matches TF-IDF
        results = [item[1] for item in scores if item[0] > 0]
        
        if not results:
            # Word overlap fallback
            overlap_scores = []
            for chunk in self.chunks:
                overlap = len(set(tokenize(chunk["text"])) & set(query_tokens))
                overlap_scores.append((overlap, chunk))
            overlap_scores.sort(key=lambda x: x[0], reverse=True)
            return [item[1] for item in overlap_scores[:top_k]]
            
        return results[:top_k]

# PDF Parser Helper
def parse_pdf(file_path: str) -> List[Dict[str, Any]]:
    """Parses a PDF into chunks of text keeping track of pages."""
    chunks = []
    try:
        reader = pypdf.PdfReader(file_path)
        chunk_id_counter = 0
        
        for page_idx, page in enumerate(reader.pages):
            page_num = page_idx + 1
            text = page.extract_text() or ""
            # Basic text cleanups
            text = re.sub(r'\s+', ' ', text).strip()
            if not text:
                continue
                
            # Chunking strategy: split into windows of ~700 chars with 150 chars overlap
            chunk_size = 700
            overlap = 150
            
            start = 0
            while start < len(text):
                end = min(start + chunk_size, len(text))
                
                # If we are not at the end of the text, try to find the nearest space
                # to avoid cutting off mid-word
                if end < len(text):
                    last_space = text.rfind(' ', start, end)
                    if last_space != -1 and last_space > start + overlap:
                        end = last_space
                        
                chunk_text = text[start:end].strip()
                if chunk_text:
                    chunks.append({
                        "id": f"c_{chunk_id_counter}",
                        "text": chunk_text,
                        "page": page_num
                    })
                    chunk_id_counter += 1
                
                if end >= len(text):
                    break
                start = end - overlap

                    
    except Exception as e:
        logger.error(f"Error parsing PDF {file_path}: {e}")
        raise RuntimeError(f"Failed to parse PDF: {str(e)}")
        
    return chunks

# Persistence Helpers
def save_document_to_disk(doc_id: str, name: str, chunks: List[Dict[str, Any]]):
    """Saves parsed document data as a JSON file to data/."""
    file_path = os.path.join(DATA_DIR, f"{doc_id}.json")
    with open(file_path, "w", encoding="utf-8") as f:
        json.dump({"id": doc_id, "name": name, "chunks": chunks}, f, ensure_ascii=False, indent=2)
    logger.info(f"Saved document {doc_id} ({name}) to disk.")

def load_documents_from_disk():
    """Loads all parsed JSON documents from data/ on startup."""
    global DOCUMENTS_INDEX, SEARCH_INDEXES
    logger.info("Loading indexed documents from disk...")
    for filename in os.listdir(DATA_DIR):
        if filename.endswith(".json"):
            file_path = os.path.join(DATA_DIR, filename)
            try:
                with open(file_path, "r", encoding="utf-8") as f:
                    doc_data = json.load(f)
                    doc_id = doc_data["id"]
                    name = doc_data["name"]
                    chunks = doc_data["chunks"]
                    
                    DOCUMENTS_INDEX[doc_id] = {
                        "name": name,
                        "chunks": chunks
                    }
                    SEARCH_INDEXES[doc_id] = SimpleSearchIndex(chunks)
                    logger.info(f"Successfully loaded document: {doc_id} ({name})")
            except Exception as e:
                logger.error(f"Error loading {filename}: {e}")

# API Request/Response Schemas
class QueryRequest(BaseModel):
    document_id: str
    query: str
    api_key: Optional[str] = None  # Key can be sent by client front-end
    top_k: Optional[int] = 4

class QueryResponse(BaseModel):
    answer: str
    sources: List[Dict[str, Any]]
    rag_mode: str  # "gemini" or "search_only"

# Startup event to preload the default document
@app.on_event("startup")
def startup_event():
    # Load any already parsed files
    load_documents_from_disk()
    
    # Preload Default QA-Document.pdf if present and not already indexed
    default_pdf_path = os.path.join(WORKSPACE_DIR, "QA-Document.pdf")
    if os.path.exists(default_pdf_path) and "default" not in DOCUMENTS_INDEX:
        logger.info("Parsing and indexing default QA-Document.pdf...")
        try:
            chunks = parse_pdf(default_pdf_path)
            doc_name = "Meridian Quality Assurance Manual (QA-MAN-001)"
            DOCUMENTS_INDEX["default"] = {
                "name": doc_name,
                "chunks": chunks
            }
            SEARCH_INDEXES["default"] = SimpleSearchIndex(chunks)
            save_document_to_disk("default", doc_name, chunks)
            logger.info("Default QA-Document successfully loaded and indexed.")
        except Exception as e:
            logger.error(f"Failed to index default PDF: {e}")

# API Endpoints
@app.get("/api/config")
def get_config():
    """Returns application configuration and API key availability."""
    has_key = bool(os.environ.get("GEMINI_API_KEY"))
    return {
        "has_server_api_key": has_key,
        "mode": "gemini" if has_key else "search_only"
    }

@app.get("/api/documents")

def get_documents():
    """Lists all loaded documents and metadata."""
    result = []
    for doc_id, doc_info in DOCUMENTS_INDEX.items():
        # Count unique pages
        pages = set(chunk["page"] for chunk in doc_info["chunks"])
        result.append({
            "id": doc_id,
            "name": doc_info["name"],
            "chunk_count": len(doc_info["chunks"]),
            "page_count": len(pages)
        })
    return result

@app.post("/api/upload")
def upload_document(file: UploadFile = File(...), document_name: Optional[str] = Form(None)):
    """Uploads a PDF, parses it, and indexes it for search."""
    if not file.filename.endswith('.pdf'):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")
        
    doc_id = str(uuid.uuid4())
    doc_name = document_name or file.filename.replace(".pdf", "")
    
    # Save upload file
    temp_file_path = os.path.join(UPLOADS_DIR, f"{doc_id}.pdf")
    try:
        with open(temp_file_path, "wb") as buffer:
            buffer.write(file.file.read())
            
        # Parse and chunk PDF
        chunks = parse_pdf(temp_file_path)
        if not chunks:
            raise HTTPException(status_code=400, detail="The PDF contains no readable text.")
            
        # Index document
        DOCUMENTS_INDEX[doc_id] = {
            "name": doc_name,
            "chunks": chunks
        }
        SEARCH_INDEXES[doc_id] = SimpleSearchIndex(chunks)
        
        # Persist data
        save_document_to_disk(doc_id, doc_name, chunks)
        
        return {
            "id": doc_id,
            "name": doc_name,
            "message": "Document parsed and indexed successfully.",
            "chunk_count": len(chunks)
        }
    except Exception as e:
        logger.error(f"Error uploading document: {e}")
        # Clean up temp file if it exists
        if os.path.exists(temp_file_path):
            os.remove(temp_file_path)
        raise HTTPException(status_code=500, detail=f"Failed to process PDF: {str(e)}")

@app.get("/api/documents/{doc_id}/content")
def get_document_content(doc_id: str):
    """Returns the details and all text chunks of a specific document."""
    if doc_id not in DOCUMENTS_INDEX:
        raise HTTPException(status_code=404, detail="Document not found.")
    return {
        "id": doc_id,
        "name": DOCUMENTS_INDEX[doc_id]["name"],
        "chunks": DOCUMENTS_INDEX[doc_id]["chunks"]
    }

@app.post("/api/query", response_model=QueryResponse)
def query_document(request: QueryRequest, x_api_key: Optional[str] = Header(None)):
    """Queries a document using TF-IDF local retrieval, and returns an LLM-synthesized RAG answer or search results."""
    doc_id = request.document_id
    if doc_id not in DOCUMENTS_INDEX:
        raise HTTPException(status_code=404, detail="Document not found.")
        
    query_text = request.query
    top_k = request.top_k or 4
    
    # 1. Retrieve the most relevant chunks using local search index
    search_index = SEARCH_INDEXES[doc_id]
    retrieved_chunks = search_index.search(query_text, top_k=top_k)
    
    if not retrieved_chunks:
        return QueryResponse(
            answer="I could not find any matching information in the document.",
            sources=[],
            rag_mode="search_only"
        )
        
    # 2. Check if a Gemini API key is available
    # Priority: 1. Request payload key, 2. Request header key, 3. Server environment key
    req_key = request.api_key.strip() if request.api_key else None
    hdr_key = x_api_key.strip() if x_api_key else None
    env_key = os.environ.get("GEMINI_API_KEY", "").strip() or None
    api_key = req_key or hdr_key or env_key
    
    if not api_key:
        # Fallback Search-Only Mode
        answer_parts = [
            "### Search Results (Search-Only Mode)\n",
            "> **Note:** To enable AI-generated answers, please configure your Gemini API Key in the settings panel.\n",
            "Here are the most relevant excerpts found in the document:\n"
        ]
        for idx, chunk in enumerate(retrieved_chunks):
            answer_parts.append(f"**Snippet {idx + 1} (Page {chunk['page']}):**")
            answer_parts.append(f"> {chunk['text']}\n")
            
        return QueryResponse(
            answer="\n".join(answer_parts),
            sources=retrieved_chunks,
            rag_mode="search_only"
        )
        
    # 3. Perform RAG using Gemini API
    try:
        genai.configure(api_key=api_key)
        
        # Build context
        context_blocks = []
        for chunk in retrieved_chunks:
            context_blocks.append(f"[Page {chunk['page']}]\n{chunk['text']}")
        context_text = "\n\n---\n\n".join(context_blocks)
        
        # System instructions and prompt
        system_instruction = (
            "You are a helpful, expert Quality Assurance assistant for the document. "
            "Analyze the provided context from the document and answer the user's question. "
            "Base your answer strictly on the provided context. If the answer is not in the context, "
            "clearly state that you cannot find the answer in the document."
        )
        
        prompt = f"""You are analyzing the document: "{DOCUMENTS_INDEX[doc_id]['name']}"

Context from the document:
=========================================
{context_text}
=========================================

User's Question: {query_text}

Instructions:
1. Base your answer STRICTLY on the provided context. Do not make assumptions or extrapolate beyond what is stated.
2. If the context does not contain enough information to answer, state: "I cannot find the answer in the document."
3. Be clear, concise, and professional.
4. Format your answer in clean Markdown (including lists, headers, bold text).
5. Cite page numbers where the information was found using the format [Page X].
"""

        # Call Gemini model using official SDK model name
        model = genai.GenerativeModel(
            model_name="gemini-1.5-flash",
            system_instruction=system_instruction
        )
        response = model.generate_content(prompt)

        
        return QueryResponse(
            answer=response.text,
            sources=retrieved_chunks,
            rag_mode="gemini"
        )
        
    except Exception as e:
        logger.error(f"Error calling Gemini API: {e}")
        # Return fallback answer along with retrieved chunks
        error_msg = str(e)
        answer_parts = [
            f"### Error communicating with Gemini API\n",
            f"**Error details:** `{error_msg}`\n",
            "Please check that your API Key is valid.\n",
            "**Fallback search results:**\n"
        ]
        for idx, chunk in enumerate(retrieved_chunks):
            answer_parts.append(f"**Snippet {idx + 1} (Page {chunk['page']}):**")
            answer_parts.append(f"> {chunk['text']}\n")
            
        return QueryResponse(
            answer="\n".join(answer_parts),
            sources=retrieved_chunks,
            rag_mode="search_only"
        )

# Serve Frontend static files
static_dir = os.path.join(WORKSPACE_DIR, "static")
os.makedirs(static_dir, exist_ok=True)

app.mount("/", StaticFiles(directory=static_dir, html=True), name="static")

# Catch-all route to serve index.html for UI client-side routing
@app.exception_handler(404)
async def custom_404_handler(request, exc):
    # If the request is not for /api, serve index.html
    if not request.url.path.startswith("/api"):
        index_path = os.path.join(static_dir, "index.html")
        if os.path.exists(index_path):
            with open(index_path, "r", encoding="utf-8") as f:
                return HTMLResponse(f.read())
    return JSONResponse(status_code=404, content={"detail": "Not Found"})
