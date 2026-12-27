# ResumeMatch AI
## Live Demo

[Visit ResumeMatch AI](https://resumematch-ai-dusky.vercel.app/)

The public deployment demonstrates the application using example reports.
Live Gemini AI analysis is available in the local development version.

An AI-powered resume analysis and job matching application,
built with React, Express and Google Gemini.

## Overview

ResumeMatch AI helps job seekers compare fictional
resumes against job descriptions, identify skill gaps,
and prepare stronger job applications.

## Features

- PDF and DOCX resume uploads
- Server-side document text extraction
- Gemini AI-powered resume analysis
- Estimated skill overlap score
- Evidence-based skill matching
- Resume improvement suggestions
- Interview preparation questions
- Template-based cover letter generation
- Local demo analysis history
- Light and dark themes
- Responsive user interface

## Technologies

### Frontend
- React
- Vite
- JavaScript
- CSS

### Backend
- Node.js
- Express.js
- Multer
- pdf-parse
- Mammoth

### Artificial Intelligence
- Google Gemini 3.1 Flash-Lite
- Gemini Interactions REST API
- Structured JSON responses
- Prompt engineering
- AI output validation

## Application Architecture

React Frontend
→ Express REST API
→ Resume Text Extraction
→ Gemini AI
→ Response Validation
→ Analysis Report

## Local Installation

Developed using Node.js 26.

Clone the repository and open the project folder.

### Backend

```bash
cd backend
npm ci
```

Create a `.env` file based on `.env.example`.

```env
GEMINI_API_KEY=your_gemini_api_key
```

Start the server:

```bash
node --env-file=.env server.js
```

Backend URL: http://localhost:5000

### Frontend

Open another terminal from the project root.

```bash
cd frontend
npm ci
npm run dev
```

Frontend URL: http://localhost:5173

## Testing

Run the backend automated tests:

```bash
cd backend
node --test ai-analyzer.test.js
```

Run frontend quality checks:

```bash
cd frontend
npm run lint
npm run build
```

The application has passed 14 automated AI response
and request handling tests using simulated responses.

Real Gemini requests and frontend workflows were also
manually tested using fictional PDF and DOCX resumes.

## Privacy and Limitations

- The public portfolio demo uses labeled example reports.
- Real AI analysis is available in local development.
- Use fictional data only with the Gemini free tier.
- API credentials remain on the backend.
- Original uploaded resumes are not stored on disk.
- Local demo reports may contain resume excerpts and are
  saved in browser storage until removed or cleared.
- AI suggestions may contain inaccurate or unconfirmed
  details and must be reviewed before use.
- Match scores estimate skill overlap and do not predict
  hiring decisions.
- The backend is a local learning implementation, not
  a production-ready service for public file uploads.

## AI-Assisted Development

ChatGPT and Claude were used for planning, code generation,
implementation guidance, debugging, testing and code review.

## Developer

**Zoya Zahoor**

BS Information Technology
Bahauddin Zakariya University, Multan

GitHub: https://github.com/zoyadev-123