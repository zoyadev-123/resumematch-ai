const { PDFParse } = require('pdf-parse');
const mammoth = require('mammoth');
const path = require('node:path');

const MAX_FILE_SIZE = 5 * 1024 * 1024;

async function extractResumeText(buffer, filename) {
    const extension = path.extname(filename).toLowerCase();

    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw new Error('Resume file is empty.');
    }

    if (buffer.length > MAX_FILE_SIZE) {
        throw new Error('Resume exceeds 5 MB limit.');
    }

    let text = '';

    if (extension === '.pdf') {
        if (buffer.subarray(0, 5).toString() !== '%PDF-') {
            throw new Error('Invalid PDF file.');
        }

        const parser = new PDFParse({
            data: new Uint8Array(buffer),
            isEvalSupported: false
        });

        try {
            const result = await parser.getText();
            text = result.text;
        } finally {
            await parser.destroy();
        }

    } else if (extension === '.docx') {
        if (buffer.subarray(0, 4).toString('hex') !== '504b0304') {
            throw new Error('Invalid DOCX file.');
        }

        const result = await mammoth.extractRawText(
            { buffer },
            { externalFileAccess: false }
        );
        text = result.value;

    } else {
        throw new Error('Only PDF and DOCX files are supported.');
    }

    text = text.trim();

    if (!text) {
        throw new Error('No readable text found in resume.');
    }

    if (text.length > 30000) {
        throw new Error('Resume contains too much text.');
    }

    return text;
}

module.exports = { extractResumeText };