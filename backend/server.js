const express = require('express');
const multer = require('multer');
const { extractResumeText } = require('./resume-parser');
const { analyzeResume } = require('./ai-analyzer');

const app = express();
const PORT = process.env.PORT || 5000;

app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
        fields: 2,
        fieldSize: 40 * 1024,
        parts: 4
    }
});

let analysisInProgress = false;

app.get('/api/health', (req, res) => {
    res.json({
        message: 'ResumeMatch AI API is running!'
    });
});

app.post('/api/extract', upload.single('resume'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({
            message: 'Please upload a resume.'
        });
    }

    try {
        const text = await extractResumeText(
            req.file.buffer,
            req.file.originalname
        );

        res.json({
            message: 'Resume extracted successfully!',
            characterCount: text.length
        });

    } catch {
        res.status(422).json({
            message: 'Unable to read resume.'
        });
    }
});

app.post(
    '/api/analyses',
    (req, res, next) => {
        if (req.get('X-ResumeMatch-Demo') !== '1') {
            return res.status(403).json({
                message: 'Local demo request required.'
            });
        }
        next();
    },
    upload.single('resume'),
    async (req, res) => {

        if (!req.file) {
            return res.status(400).json({
                message: 'Please upload a resume.'
            });
        }

        const { jobTitle, jobDescription } = req.body;

        if (
            typeof jobTitle !== 'string' ||
            typeof jobDescription !== 'string' ||
            jobTitle.trim().length < 2 ||
            jobTitle.length > 120 ||
            jobDescription.trim().length < 50 ||
            jobDescription.length > 10000
        ) {
            return res.status(400).json({
                message: 'Please enter a valid job title and description.'
            });
        }

        if (analysisInProgress) {
            return res.status(429).json({
                message: 'An analysis is already running. Please wait.'
            });
        }

        analysisInProgress = true;

        try {
            let resumeText;

            try {
                resumeText = await extractResumeText(
                    req.file.buffer,
                    req.file.originalname
                );
            } catch {
                return res.status(422).json({
                    message: 'Unable to read resume.'
                });
            }

            const report = await analyzeResume({
                resumeText,
                jobTitle,
                jobDescription
            });

            res.json(report);

        } catch (error) {
            if (error.name === 'AnalysisError') {
                return res.status(error.status).json({
                    message: error.message
                });
            }

            res.status(500).json({
                message: 'Unable to complete analysis.'
            });

        } finally {
            analysisInProgress = false;
        }
    }
);

app.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) {
        return res.status(
            error.code === 'LIMIT_FILE_SIZE' ? 413 : 400
        ).json({
            message: 'Invalid upload or file exceeds 5 MB.'
        });
    }

    res.status(500).json({
        message: 'Internal server error.'
    });
});

app.listen(PORT, '127.0.0.1', () => {
    console.log(`Server running on port ${PORT}`);
});