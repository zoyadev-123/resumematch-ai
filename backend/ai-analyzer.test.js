'use strict'

// Run with: node --test ai-analyzer.test.js
// Gemini responses are simulated, so this needs no API key and uses no quota.

const { test, beforeEach, afterEach } = require('node:test')
const assert = require('node:assert/strict')

process.env.GEMINI_API_KEY = 'test-key-not-real'
const { analyzeResume } = require('./ai-analyzer')

const INPUT = {
  jobTitle: 'Frontend Developer',
  jobDescription:
    'We need React, Python, Git and JavaScript every day. Experience with Docker and C++ is a plus.',
  resumeText:
    'Sam Example, frontend developer. Built a store checkout page in React. ' +
    'Skills: JavaScript, Git. I have no experience with Docker. Studied data structures in C++.',
}

const matched = (name, requirementQuote, resumeQuote) => ({ name, requirementQuote, resumeQuote })
const missing = (name, requirementQuote) => ({ name, requirementQuote, detail: 'Not shown.' })

const REACT = matched('React', 'We need React', 'Built a store checkout page in React')

function aiOutput({ matchedSkills = [REACT], missingSkills = [] } = {}) {
  return {
    matchedSkills: matchedSkills.map((skill) => ({ detail: 'AI wording', ...skill })),
    missingSkills,
    suggestions: [1, 2, 3].map((number) => ({
      title: `Suggestion ${number}`,
      detail: 'Shows your work more clearly.',
      before: 'Built a store checkout page in React',
      after: 'Built a store checkout page in React for [number of users] users.',
    })),
    interviewQuestions: [1, 2, 3, 4, 5, 6].map((number) => ({
      type: 'Technical',
      question: `Question ${number}?`,
      reason: 'It is part of the job.',
      preparation: 'Use a real example.',
    })),
  }
}

const originalFetch = globalThis.fetch
const originalInfo = console.info
const originalTimeout = AbortSignal.timeout
let output
let requests
let logs

const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

const interaction = (text, status = 'completed') => ({
  id: 'simulated',
  object: 'interaction',
  status,
  steps: [
    { type: 'thought', signature: 'simulated' },
    { type: 'model_output', content: [{ type: 'text', text }] },
  ],
})

// Replaces fetch and records what the analyzer sends.
function simulateFetch(respond) {
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options, body: JSON.parse(options.body) })
    return respond(options)
  }
}

beforeEach(() => {
  output = aiOutput()
  requests = []
  logs = []
  console.info = (...values) => logs.push(values.join(' '))
  simulateFetch(() => jsonResponse(interaction(JSON.stringify(output))))
})

afterEach(() => {
  globalThis.fetch = originalFetch
  console.info = originalInfo
  AbortSignal.timeout = originalTimeout
})

const names = (skills) => skills.map((skill) => skill.name)

test('a React quote cannot be used as evidence of Python', async () => {
  output = aiOutput({
    matchedSkills: [
      REACT,
      matched('Python', 'React, Python, Git', 'Built a store checkout page in React'),
    ],
  })
  const report = await analyzeResume(INPUT)

  assert.deepEqual(names(report.matchedSkills), ['React'])
  assert.deepEqual(names(report.missingSkills), ['Python'])
  assert.equal(report.score, 50)
})

test('a skill is ignored when its job quote does not name it', async () => {
  output = aiOutput({ missingSkills: [missing('Kubernetes', 'We need React')] })
  const report = await analyzeResume(INPUT)

  assert.deepEqual(names(report.missingSkills), [])
  assert.equal(report.score, 100)
})

test('Java is not accepted from the word JavaScript, or C from C++', async () => {
  output = aiOutput({
    matchedSkills: [REACT, matched('Java', 'Java', 'Java'), matched('C', 'C', 'C')],
  })
  const report = await analyzeResume(INPUT)

  assert.deepEqual(names(report.matchedSkills), ['React'])
  assert.deepEqual(names(report.missingSkills), [])
})

test('C++ is accepted when both documents name it', async () => {
  output = aiOutput({
    matchedSkills: [matched('C++', 'Docker and C++', 'Studied data structures in C++.')],
  })
  const report = await analyzeResume(INPUT)

  assert.deepEqual(names(report.matchedSkills), ['C++'])
})

test('a statement of no experience is not evidence, even when the quote is cut short', async () => {
  for (const quote of ['I have no experience with Docker', 'experience with Docker']) {
    output = aiOutput({
      matchedSkills: [REACT, matched('Docker', 'Experience with Docker', quote)],
    })
    const report = await analyzeResume(INPUT)

    assert.deepEqual(names(report.matchedSkills), ['React'])
    assert.deepEqual(names(report.missingSkills), ['Docker'])
  }
})

test('matched details show the verified resume quote, not AI wording', async () => {
  const report = await analyzeResume(INPUT)

  assert.equal(
    report.matchedSkills[0].detail,
    'Your resume says: "Built a store checkout page in React"',
  )
})

test('a skill named in the resume is not described as absent', async () => {
  output = aiOutput({ missingSkills: [missing('Git', 'Python, Git and JavaScript')] })
  const report = await analyzeResume(INPUT)

  assert.match(report.missingSkills[0].detail, /^Your resume mentions this/)
})

test('the response keeps the structure used by the frontend', async () => {
  output = aiOutput({ missingSkills: [missing('Python', 'React, Python')] })
  const report = await analyzeResume(INPUT)
  const keys = (value) => Object.keys(value)

  assert.deepEqual(keys(report), [
    'id',
    'isExample',
    'jobTitle',
    'score',
    'matchedSkills',
    'missingSkills',
    'suggestions',
    'interviewQuestions',
  ])
  assert.equal(report.isExample, false)
  assert.deepEqual(keys(report.matchedSkills[0]), ['name', 'detail'])
  assert.deepEqual(keys(report.missingSkills[0]), ['name', 'detail'])
  assert.deepEqual(keys(report.suggestions[0]), ['title', 'detail', 'before', 'after'])
  assert.deepEqual(keys(report.interviewQuestions[0]), [
    'id',
    'type',
    'question',
    'reason',
    'preparation',
  ])
})

/* ---------- Gemini request layer ---------- */

const LOG_FORMAT = /^\[ai-analyzer\] Gemini HTTP status=(\d{3}|none) elapsed=\d+ms$/

test('the request uses the documented endpoint, headers and settings', async () => {
  await analyzeResume(INPUT)

  assert.equal(requests.length, 1)
  const [{ url, options, body }] = requests
  assert.equal(url, 'https://generativelanguage.googleapis.com/v1beta/interactions')
  assert.equal(options.method, 'POST')
  assert.equal(options.headers['Api-Revision'], '2026-05-20')
  assert.equal(options.headers['x-goog-api-key'], 'test-key-not-real')
  assert.ok(options.signal instanceof AbortSignal)
  assert.equal(body.model, 'gemini-3.1-flash-lite')
  assert.equal(body.store, false)
  assert.equal(body.tools, undefined)
  assert.equal(body.response_format.type, 'text')
  assert.equal(body.response_format.mime_type, 'application/json')
  assert.equal(body.response_format.schema.type, 'object')
  assert.equal(options.body.includes('test-key-not-real'), false)
})

test('text split across model_output content is joined', async () => {
  const text = JSON.stringify(output)
  const result = interaction(text)
  result.steps[1].content = [
    { type: 'text', text: text.slice(0, 100) },
    { type: 'text', text: text.slice(100) },
  ]
  simulateFetch(() => jsonResponse(result))

  assert.equal((await analyzeResume(INPUT)).score, 100)
})

test('HTTP errors are sent once and mapped to safe errors', async () => {
  const cases = [
    [400, 'AI_UNAVAILABLE'],
    [403, 'NOT_CONFIGURED'],
    [429, 'AI_RATE_LIMITED'],
    [500, 'AI_UNAVAILABLE'],
    [503, 'AI_RATE_LIMITED'],
  ]
  for (const [status, code] of cases) {
    requests = []
    simulateFetch(() => jsonResponse({ error: { message: 'internal detail' } }, status))

    await assert.rejects(analyzeResume(INPUT), (error) => {
      assert.equal(error.code, code)
      assert.equal(error.message.includes('internal detail'), false)
      return true
    })
    assert.equal(requests.length, 1)
    assert.match(logs.at(-1), new RegExp(`status=${status} `))
  }
})

test('unusable output is requested again once, then reported', async () => {
  simulateFetch(() => jsonResponse(interaction(JSON.stringify(output), 'incomplete')))

  await assert.rejects(analyzeResume(INPUT), { code: 'AI_INVALID_OUTPUT', status: 502 })
  assert.equal(requests.length, 2)
})

test('the timeout aborts the HTTP request and is not retried', async () => {
  AbortSignal.timeout = () => originalTimeout.call(AbortSignal, 30)
  let wasAborted = false
  simulateFetch(
    ({ signal }) =>
      new Promise((_, reject) => {
        // A real request keeps Node running while it waits. This timer does the same.
        const keepAlive = setTimeout(() => {}, 5000)
        signal.addEventListener('abort', () => {
          clearTimeout(keepAlive)
          wasAborted = true
          reject(signal.reason)
        })
      }),
  )

  await assert.rejects(analyzeResume(INPUT), { code: 'AI_TIMEOUT', status: 504 })
  assert.equal(wasAborted, true)
  assert.equal(requests.length, 1)
  assert.match(logs[0], /status=none /)
})

test('logs contain only the HTTP status and elapsed time', async () => {
  await analyzeResume(INPUT)

  assert.equal(logs.length, 1)
  assert.match(logs[0], LOG_FORMAT)
})