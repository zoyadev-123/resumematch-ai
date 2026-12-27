import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import './App.css'

/* ==========================================================================
   1. Configuration
   ========================================================================== */

// Frontend phase: keep this false. No resume or job text leaves the browser.
// When the Express API exists, set it to true and see section 3.
const USE_LIVE_API = import.meta.env.DEV
const API_BASE_URL = ''

const THEME_KEY = 'resumematch-theme'
const MAX_FILE_SIZE = 5 * 1024 * 1024
const MIN_DESCRIPTION = 50
const MAX_DESCRIPTION = 10000

const FILE_TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}
const ACCEPTED_FILES = ['.pdf', '.docx', ...Object.values(FILE_TYPES)].join(',')

const NAV_LINKS = [
  { href: '#analyze', label: 'Analyze' },
  { href: '#report', label: 'Report' },
  { href: '#cover-letter', label: 'Cover letter' },
  { href: '#interview', label: 'Interview prep' },
  { href: '#history', label: 'History' },
]

/* ==========================================================================
   2. Example data
   A fictional resume compared with a fictional job post. Nothing here is
   produced by AI, and nothing here depends on the file a visitor selects.
   ========================================================================== */

// "found" links a phrase to the example resume: true = matched, false = missing.
const EXAMPLE_JOB_POST = [
  { text: 'You will build ' },
  { text: 'responsive', found: true },
  { text: ' and ' },
  { text: 'accessible', found: true },
  { text: ' pages with ' },
  { text: 'React', found: true },
  { text: ', modern ' },
  { text: 'JavaScript', found: true },
  { text: ' and ' },
  { text: 'TypeScript', found: false },
  { text: '. You turn ' },
  { text: 'Figma', found: true },
  { text: ' files into clean ' },
  { text: 'HTML and CSS', found: true },
  { text: ', connect them to ' },
  { text: 'REST APIs', found: true },
  { text: ' and keep them within our ' },
  { text: 'performance budgets', found: false },
  { text: '. Changes are reviewed in ' },
  { text: 'Git', found: true },
  { text: ', covered by ' },
  { text: 'automated tests', found: false },
  { text: ' and released through ' },
  { text: 'CI/CD', found: false },
  { text: '.' },
]

// This object is also the response shape the future API should return
// (with isExample set to false).
const EXAMPLE_REPORT = {
  id: 'example',
  isExample: true,
  jobTitle: 'Junior Frontend Developer',
  score: 67,
  matchedSkills: [
    { name: 'React', detail: 'Used in two listed projects' },
    { name: 'JavaScript', detail: 'Skills section and both projects' },
    { name: 'HTML and CSS', detail: 'Skills section' },
    { name: 'REST APIs', detail: 'Weather project fetches live data' },
    { name: 'Responsive design', detail: 'Store project, second bullet' },
    { name: 'Accessibility', detail: 'Keyboard navigation in the store project' },
    { name: 'Git', detail: 'Skills section' },
    { name: 'Figma', detail: 'Internship, first bullet' },
  ],
  missingSkills: [
    { name: 'TypeScript', detail: 'Listed in the job post. If you have used it, say where.' },
    { name: 'Automated testing', detail: 'No tests are mentioned in any project.' },
    { name: 'CI/CD', detail: 'If a project deploys automatically, describe that setup.' },
    { name: 'Performance budgets', detail: 'No load time or bundle size work is described.' },
  ],
  suggestions: [
    {
      title: 'Say what you built, not what you were responsible for',
      detail: 'The verb and the outcome help a recruiter picture your work.',
      before: 'Responsible for the website frontend.',
      after: 'Built the product listing and checkout pages in React.',
    },
    {
      title: 'Show skills inside a project',
      detail:
        'Git appears only in the skills list. A line about branches or pull requests shows how you used it.',
      before: 'Skills: Git',
      after: 'Managed features on Git branches and merged them by pull request.',
    },
    {
      title: 'Add numbers you can prove',
      detail:
        'Page counts, users or load times make a bullet concrete. Leave the number out if you did not measure it.',
      before: 'Improved the loading speed of the site.',
      after: 'Reduced load time from [measured value] to [measured value].',
    },
  ],
  interviewQuestions: [
    {
      id: 'q1',
      type: 'Technical',
      question: 'How do you decide where state should live in a React app?',
      reason: 'React is central to the job, and this shows whether you plan data flow.',
      preparation:
        'Pick one of your projects. Explain which component owns a piece of state, what reads it, and what you would change now.',
    },
    {
      id: 'q2',
      type: 'Technical',
      question: 'What happens in your interface when an API request fails?',
      reason: 'The job connects pages to REST APIs, so failure handling is daily work.',
      preparation:
        'Walk through loading, empty and error states. Mention how the person can retry and what they are told.',
    },
    {
      id: 'q3',
      type: 'Skill gap',
      question: 'We use TypeScript every day. What is your experience with it?',
      reason: 'TypeScript is in the job post but not in the example resume.',
      preparation:
        'Be direct about your real level. Describe anything you have done to learn it and how you picked up a similar tool before.',
    },
    {
      id: 'q4',
      type: 'Skill gap',
      question: 'How would you test a checkout form?',
      reason: 'Automated tests are requested and the example resume has none.',
      preparation:
        'List the cases first: valid order, missing field, failed payment. Then say which you would automate and why.',
    },
    {
      id: 'q5',
      type: 'Behavioral',
      question: 'Tell me about feedback that changed how you built something.',
      reason: 'Code review is part of the role.',
      preparation:
        'Use a real situation. Cover what you had built, what the feedback was, what you changed and what you learned.',
    },
    {
      id: 'q6',
      type: 'Behavioral',
      question: 'Describe a time you had to deliver with unclear requirements.',
      reason: 'Junior developers often receive tasks that need clarifying.',
      preparation:
        'Focus on the questions you asked and the assumption you checked first, not only on the result.',
    },
  ],
}

/* ==========================================================================
   3. API layer
   The interface only calls analyzeResume(). Planned Express contract:

     POST /api/analyses   (multipart/form-data)
       resume          File, field name "resume" (use multer on the server)
       jobTitle        string
       jobDescription  string
     200 -> same shape as EXAMPLE_REPORT, with isExample: false
     4xx/5xx -> { "message": "Text that is safe to show to the user" }

   Repeat every file check on the server. Browser checks can be bypassed.
   AI provider keys belong on the server, never in a VITE_ variable.
   ========================================================================== */
async function requestLiveAnalysis({ file, jobTitle, jobDescription, signal }) {
  if (!window.confirm(
    'Use fictional data only. Resume text and job details are sent to Gemini free tier. Demo reports may be saved in this browser until cleared. Continue?'
  )) {
    throw new Error('Analysis cancelled.')
  }
  const body = new FormData()
  body.append('resume', file)
  body.append('jobTitle', jobTitle)
  body.append('jobDescription', jobDescription)

  const response = await fetch(`${API_BASE_URL}/api/analyses`, {
  method: 'POST',
  headers: {
    'X-ResumeMatch-Demo': '1'
  },
  body,
  signal
})
  const data = await response.json().catch(() => null)

  if (!response.ok || !data) {
    throw new Error(data?.message ?? 'The server could not analyze this resume. Try again shortly.')
  }
  return data
}

// Waits briefly so the loading state is visible, then returns the fixed example.
// Open the app with ?demo=error in the address to see the error state.
function loadExampleReport({ signal }) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const shouldFail = new URLSearchParams(window.location.search).get('demo') === 'error'
      if (shouldFail) {
        reject(
          new Error('This is a simulated failure. Remove ?demo=error from the address to turn it off.'),
        )
      } else {
        resolve(EXAMPLE_REPORT)
      }
    }, 1600)

    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(new DOMException('Cancelled', 'AbortError'))
      },
      { once: true },
    )
  })
}

function analyzeResume(input) {
  return USE_LIVE_API ? requestLiveAnalysis(input) : loadExampleReport(input)
}

/* ==========================================================================
   4. Helpers
   ========================================================================== */

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} bytes`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// Returns an error message, or an empty string when the file is acceptable.
async function validateResumeFile(file) {
  const extension = file.name.split('.').pop().toLowerCase()

  if (!Object.hasOwn(FILE_TYPES, extension)) {
    return 'This file type is not supported. Choose a PDF or DOCX file.'
  }
  if (file.type && file.type !== FILE_TYPES[extension] && file.type !== 'application/octet-stream') {
    return `This file is not a valid ${extension.toUpperCase()}. Export it again and retry.`
  }
  if (file.size === 0) {
    return 'This file is empty. Choose another file.'
  }
  if (file.size > MAX_FILE_SIZE) {
    return 'This file is larger than 5 MB. Choose a smaller one.'
  }

  // Read only the first bytes to catch renamed files. The content is not kept.
  try {
    const bytes = new Uint8Array(await file.slice(0, 1024).arrayBuffer())
    const header = String.fromCharCode(...bytes)
    const isValid = extension === 'pdf' ? header.includes('%PDF-') : header.startsWith('PK')
    if (!isValid) {
      return `This file does not contain ${extension.toUpperCase()} data. Export it again and retry.`
    }
  } catch {
    return 'This file could not be read. Check that it still exists, then choose it again.'
  }
  return ''
}

function getInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // Storage can be blocked. Fall through to the system setting.
  }
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

/* ==========================================================================
   5. Hooks
   ========================================================================== */

// Theme preference is saved independently of local demo history.
function useTheme() {
  const [theme, setTheme] = useState(getInitialTheme)

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    try {
      localStorage.setItem(THEME_KEY, next)
    } catch {
      // The theme still changes for this visit.
    }
  }

  return [theme, toggleTheme]
}

/* ==========================================================================
   6. Shared components
   ========================================================================== */

const ICON_PATHS = {
  upload: 'M12 16V4m0 0L7 9m5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  file: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5Zm0 0v5h5M9 13h6M9 17h4',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M5 12.5 10 17l9-10',
  plus: 'M12 5v14M5 12h14',
  alert: 'M12 8v5m0 3.5v.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
}

function Icon({ name, size = 20 }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  )
}

function ExampleTag({ children = 'Example' }) {
  return <span className="example-tag">{children}</span>
}

function FieldError({ id, message }) {
  if (!message) return null
  return (
    <p className="field-error" id={id} role="alert">
      <Icon name="alert" size={18} />
      <span>{message}</span>
    </p>
  )
}

function TextField({ id, label, hint, error, multiline = false, inputRef, ...inputProps }) {
  const Control = multiline ? 'textarea' : 'input'
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && (
        <p className="field-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      <Control
        id={id}
        ref={inputRef}
        type={multiline ? undefined : 'text'}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...inputProps}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  )
}

/* ==========================================================================
   7. Header and introduction
   ========================================================================== */

function Header({ theme, onToggleTheme }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButtonRef = useRef(null)

  const handleKeyDown = (event) => {
    if (event.key === 'Escape' && menuOpen) {
      setMenuOpen(false)
      menuButtonRef.current?.focus()
    }
  }

  return (
    <header className="site-header" onKeyDown={handleKeyDown}>
      <div className="container header-inner">
        <a className="brand" href="#top">
          <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
            <rect className="brand-mark-base" width="32" height="32" rx="7" />
            <path className="brand-mark-line" d="M8 10h16M8 22h9" />
            <path className="brand-mark-match" d="M8 16h16" />
          </svg>
          ResumeMatch AI
        </a>

        <nav
          id="main-menu"
          className={`main-nav${menuOpen ? ' is-open' : ''}`}
          aria-label="Main navigation"
        >
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href} onClick={() => setMenuOpen(false)}>
              {link.label}
            </a>
          ))}
        </nav>

        <div className="header-actions">
          <button
            type="button"
            className="icon-button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>
          <button
            type="button"
            className="icon-button menu-button"
            ref={menuButtonRef}
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="main-menu"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          >
            <Icon name={menuOpen ? 'close' : 'menu'} />
          </button>
        </div>
      </div>
    </header>
  )
}

function Intro() {
  return (
    <section className="intro container" id="top" aria-labelledby="intro-title">
      <div className="intro-copy">
        <h1 id="intro-title">See which parts of the job your resume already answers</h1>
        <p>
          ResumeMatch AI reads a job post beside your resume, shows what matches and what is
          missing, and helps you prepare an honest application.
        </p>
        <div className="button-row">
          <a className="button button-primary" href="#analyze">
            Add your resume
          </a>
          <a className="button button-quiet" href="#report">
            View the example report
          </a>
        </div>
      </div>

      <figure className="job-post">
        <div className="job-post-head">
          <p className="job-post-title">Junior Frontend Developer</p>
          <ExampleTag>Example job post</ExampleTag>
        </div>
        <p className="job-post-text">
          {EXAMPLE_JOB_POST.map((part, index) => {
            if (part.found === undefined) return part.text
            return (
              <mark key={index} className={part.found ? 'mark-found' : 'mark-missing'}>
                {part.text}
                <span className="visually-hidden">
                  {part.found ? ' (found in resume)' : ' (missing from resume)'}
                </span>
              </mark>
            )
          })}
        </p>
        <figcaption>
          <span>
            <span className="key key-found" aria-hidden="true" />8 found in the example resume
          </span>
          <span>
            <span className="key key-missing" aria-hidden="true" />4 missing
          </span>
        </figcaption>
      </figure>
    </section>
  )
}

/* ==========================================================================
   8. Analyzer form
   ========================================================================== */

function ResumeUpload({ file, error, onSelect, onRemove, inputRef }) {
  const [isDragging, setIsDragging] = useState(false)
  const dragDepth = useRef(0)

  const handleDrop = (event) => {
    event.preventDefault()
    dragDepth.current = 0
    setIsDragging(false)
    const dropped = Array.from(event.dataTransfer.files)
    if (dropped.length > 0) onSelect(dropped)
  }

  const handleChange = (event) => {
    const chosen = Array.from(event.target.files)
    // Clearing the value lets the same file be chosen again after an error.
    event.target.value = ''
    if (chosen.length > 0) onSelect(chosen)
  }

  const handleRemove = () => {
    onRemove()
    inputRef.current?.focus()
  }

  return (
    <div className="field">
      <p className="field-label" id="resume-label">
        Resume
      </p>
      <p className="field-hint" id="resume-hint">
        PDF or DOCX, up to 5 MB
      </p>

      <div
        className={`dropzone${isDragging ? ' is-dragging' : ''}${error ? ' has-error' : ''}${file ? ' has-file' : ''}`}
        onDragEnter={(event) => {
          event.preventDefault()
          dragDepth.current += 1
          setIsDragging(true)
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1)
          if (dragDepth.current === 0) setIsDragging(false)
        }}
        onDrop={handleDrop}
      >
        <input
          className="visually-hidden dropzone-input"
          id="resume-file"
          ref={inputRef}
          type="file"
          accept={ACCEPTED_FILES}
          onChange={handleChange}
          aria-labelledby="resume-label resume-button"
          aria-invalid={error ? true : undefined}
          aria-describedby={`resume-hint${error ? ' resume-error' : ''}`}
        />
        <span className="dropzone-icon">
          <Icon name={file ? 'file' : 'upload'} size={28} />
        </span>
        <div className="dropzone-text" aria-live="polite">
          {file ? (
            <>
              <p className="dropzone-title">{file.name}</p>
              <p>{formatFileSize(file.size)}, ready to use</p>
            </>
          ) : (
            <>
              <p className="dropzone-title">
                {isDragging ? 'Drop to add this file' : 'Drag your resume here'}
              </p>
              <p>or choose it from your device</p>
            </>
          )}
        </div>
        <div className="button-row">
          <label className="button button-secondary" htmlFor="resume-file" id="resume-button">
            {file ? 'Replace file' : 'Choose file'}
          </label>
          {file && (
            <button type="button" className="button button-quiet" onClick={handleRemove}>
              Remove
            </button>
          )}
        </div>
      </div>
      <FieldError id="resume-error" message={error} />
    </div>
  )
}

function Analyzer({ jobTitle, onJobTitleChange, isLoading, onAnalyze }) {
  const [file, setFile] = useState(null)
  const [description, setDescription] = useState('')
  const [errors, setErrors] = useState({})
  const fileRef = useRef(null)
  const titleRef = useRef(null)
  const descriptionRef = useRef(null)
  const latestSelection = useRef(0)

  const setError = (field, message) => setErrors((current) => ({ ...current, [field]: message }))

  const handleSelect = async (files) => {
    if (isLoading) return
    const selection = ++latestSelection.current
    if (files.length > 1) {
      setFile(null)
      setError('file', 'Add one resume at a time.')
      return
    }
    const message = await validateResumeFile(files[0])
    // Ignore this result if another file was chosen while it was being checked.
    if (selection !== latestSelection.current) return
    setFile(message ? null : files[0])
    setError('file', message)
  }

  const handleRemove = () => {
    latestSelection.current += 1
    setFile(null)
    setError('file', '')
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    const title = jobTitle.trim()
    const text = description.trim()

    const nextErrors = {
      file: file ? '' : errors.file || 'Add your resume to continue.',
      title: title.length >= 2 ? '' : 'Enter the job title you are applying for.',
      description:
        text.length >= MIN_DESCRIPTION
          ? ''
          : `Paste more of the job description. At least ${MIN_DESCRIPTION} characters are needed.`,
    }
    setErrors(nextErrors)

    if (nextErrors.file) fileRef.current?.focus()
    else if (nextErrors.title) titleRef.current?.focus()
    else if (nextErrors.description) descriptionRef.current?.focus()
    else onAnalyze({ file, jobTitle: title, jobDescription: text })
  }

  return (
    <section className="section container" id="analyze" aria-labelledby="analyze-title">
      <div className="section-head">
        <h2 id="analyze-title">Compare your resume with a job</h2>
        {!USE_LIVE_API && (
          <p>
            AI analysis is not connected yet. You can try the whole form, and it will open a fixed
            example report. Your file stays in this browser tab.
          </p>
        )}
      </div>

      <form className="analyzer" onSubmit={handleSubmit} noValidate>
        <fieldset disabled={isLoading}>
          <legend className="visually-hidden">Resume and job details</legend>
          <div className="analyzer-grid">
            <ResumeUpload
              file={file}
              error={errors.file}
              onSelect={handleSelect}
              onRemove={handleRemove}
              inputRef={fileRef}
            />
            <div className="analyzer-job">
              <TextField
                id="job-title"
                label="Target job title"
                placeholder="Frontend Developer"
                value={jobTitle}
                maxLength={120}
                autoComplete="organization-title"
                required
                inputRef={titleRef}
                error={errors.title}
                onChange={(event) => {
                  onJobTitleChange(event.target.value)
                  if (errors.title) setError('title', '')
                }}
              />
              <TextField
                id="job-description"
                label="Job description"
                hint="Paste the full post, including the requirements"
                multiline
                rows={9}
                value={description}
                maxLength={MAX_DESCRIPTION}
                required
                inputRef={descriptionRef}
                error={errors.description}
                onChange={(event) => {
                  setDescription(event.target.value)
                  if (errors.description) setError('description', '')
                }}
              />
              <p className="character-count">
                {description.length.toLocaleString('en-US')} of{' '}
                {MAX_DESCRIPTION.toLocaleString('en-US')} characters
              </p>
            </div>
          </div>
          <div className="analyzer-footer">
            <p>Your resume and job description are never saved to browser storage.</p>
            <button type="submit" className="button button-primary button-large">
              {isLoading ? 'Working' : 'Analyze Resume'}
            </button>
          </div>
        </fieldset>
      </form>
    </section>
  )
}

/* ==========================================================================
   9. Report
   ========================================================================== */

function ReportLoading({ onCancel }) {
  return (
    <div className="report-state">
      <div className="state-row">
        <span className="spinner" aria-hidden="true" />
        <div>
          <p className="state-title">
            {USE_LIVE_API ? 'Analyzing your resume' : 'Loading the example report'}
          </p>
          <p>
            {USE_LIVE_API
              ? 'This can take up to a minute.'
              : 'Your resume is not being analyzed or uploaded.'}
          </p>
        </div>
        <button type="button" className="button button-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
      <div className="skeleton" aria-hidden="true">
        <span className="skeleton-score" />
        <span className="skeleton-bar" />
        <span />
        <span />
        <span />
      </div>
    </div>
  )
}

function ReportError({ message, onRetry, onDismiss }) {
  return (
    <div className="report-state report-error" role="alert">
      <div className="state-row">
        <Icon name="alert" size={28} />
        <div>
          <p className="state-title">The report could not be loaded</p>
          <p>{message}</p>
        </div>
        <div className="button-row">
          <button type="button" className="button button-primary" onClick={onRetry}>
            Try again
          </button>
          <button type="button" className="button button-quiet" onClick={onDismiss}>
            Back to report
          </button>
        </div>
      </div>
    </div>
  )
}

function MatchScore({ report }) {
  const found = report.matchedSkills.length
  const total = found + report.missingSkills.length

  return (
    <div className="score">
      <p className="score-value">
        {report.score}
        <span>%</span>
      </p>
      <div className="score-detail">
        <h3>Estimated job match</h3>
        <p>
          {found} of the {total} skills in the job post appear in the resume. This is an estimate of
          overlap, not a prediction of getting hired.
        </p>
        <div className="score-bar" aria-hidden="true">
          {Array.from({ length: total }, (_, index) => (
            <span key={index} className={index < found ? 'is-found' : ''} />
          ))}
        </div>
      </div>
    </div>
  )
}

function SkillList({ title, skills, found }) {
  return (
    <div className={`skills ${found ? 'skills-found' : 'skills-missing'}`}>
      <h3>
        {title} <span className="count">{skills.length}</span>
      </h3>
      <ul>
        {skills.map((skill) => (
          <li key={skill.name}>
            <span className="skill-icon">
              <Icon name={found ? 'check' : 'plus'} size={16} />
            </span>
            <div>
              <p className="skill-name">{skill.name}</p>
              <p>{skill.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Report({ request, report, justRan, headingRef, onCancel, onRetry, onDismiss }) {
  return (
    <section
      className="section container"
      id="report"
      aria-labelledby="report-title"
      aria-busy={request.status === 'loading'}
    >
      <div className="section-head">
        <h2 id="report-title" ref={headingRef} tabIndex={-1}>
          Analysis report
        </h2>
        {request.status === 'idle' && (
          <p>
            {report.isExample && <ExampleTag>Example report</ExampleTag>} {report.jobTitle}
          </p>
        )}
      </div>
{request.status === 'idle' && !report.isExample && (
  <p role="note">
    <strong>AI-generated guidance:</strong> Verify all
    suggestions before using them. AI may include inaccurate
    or unconfirmed details. The match score is only an estimate
    of skill overlap, not a prediction of being hired.
  </p>
)}
      {request.status === 'loading' && <ReportLoading onCancel={onCancel} />}

      {request.status === 'error' && (
        <ReportError message={request.message} onRetry={onRetry} onDismiss={onDismiss} />
      )}

      {request.status === 'idle' && (
        <>
          {report.isExample && (
            <p className="notice">
              {justRan
                ? 'Your form is complete, but your resume was not analyzed. This is the same fixed example every visitor sees.'
                : 'This report describes a fictional resume and job. It shows what a finished analysis will look like.'}
            </p>
          )}
          <MatchScore report={report} />
          <div className="skills-grid">
            <SkillList title="Matched skills" skills={report.matchedSkills} found />
            <SkillList title="Missing skills" skills={report.missingSkills} />
          </div>
          <div className="suggestions">
            <h3>Resume improvement suggestions</h3>
            <ul>
              {report.suggestions.map((item) => (
                <li key={item.title}>
                  <div>
                    <h4>{item.title}</h4>
                    <p>{item.detail}</p>
                  </div>
                  <dl>
                    <div>
                      <dt>Before</dt>
                      <dd>{item.before}</dd>
                    </div>
                    <div className="is-after">
                      <dt>After</dt>
                      <dd>{item.after}</dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
            <p className="footnote">Use a suggestion only if it is true for you.</p>
          </div>
        </>
      )}
    </section>
  )
}

/* ==========================================================================
   10. Cover letter
   The letter contains only fixed, neutral sentences and the user's own words.
   Unanswered parts stay visible as blanks instead of being invented.
   ========================================================================== */

const EMPTY_LETTER = { name: '', company: '', manager: '', experience: '', motivation: '' }

function buildLetter(details, jobTitle) {
  const fill = (value, prompt) =>
    value.trim() ? { text: value.trim() } : { text: `[${prompt}]`, blank: true }

  return [
    [{ text: `Dear ${details.manager.trim() || 'Hiring Manager'},` }],
    [
      { text: 'I am applying for the ' },
      fill(jobTitle, 'job title'),
      { text: ' position at ' },
      fill(details.company, 'company name'),
      { text: '.' },
    ],
    [fill(details.experience, 'relevant experience from your resume')],
    [fill(details.motivation, 'why you want this job')],
    [{ text: 'I would welcome the chance to discuss the role. Thank you for your time.' }],
    [{ text: 'Sincerely,\n' }, fill(details.name, 'your name')],
  ]
}

function CoverLetter({ jobTitle, onJobTitleChange }) {
  const [details, setDetails] = useState(EMPTY_LETTER)
  const [copyStatus, setCopyStatus] = useState('')

  const paragraphs = useMemo(() => buildLetter(details, jobTitle), [details, jobTitle])
  const blanks = paragraphs.flat().filter((part) => part.blank).length

  const update = (field) => (event) => {
    setDetails((current) => ({ ...current, [field]: event.target.value }))
    setCopyStatus('')
  }

  const handleCopy = async () => {
    const text = paragraphs.map((parts) => parts.map((part) => part.text).join('')).join('\n\n')
    try {
      await navigator.clipboard.writeText(text)
      setCopyStatus('Letter copied')
    } catch {
      setCopyStatus('Copying is blocked in this browser. Select the letter text instead.')
    }
  }

  return (
    <section className="section container" id="cover-letter" aria-labelledby="letter-title">
      <div className="section-head">
        <h2 id="letter-title">AI cover letter</h2>
        <p>
          AI drafting is not connected yet. For now, this template arranges your own words and adds
          no experience, skills or results for you.
        </p>
      </div>

      <div className="letter-grid">
        <div className="letter-form">
          <div className="field-pair">
            <TextField
              id="letter-name"
              label="Your name"
              value={details.name}
              onChange={update('name')}
              autoComplete="name"
              maxLength={80}
            />
            <TextField
              id="letter-company"
              label="Company"
              value={details.company}
              onChange={update('company')}
              maxLength={80}
            />
            <TextField
              id="letter-job"
              label="Job title"
              value={jobTitle}
              onChange={(event) => {
                onJobTitleChange(event.target.value)
                setCopyStatus('')
              }}
              maxLength={120}
            />
            <TextField
              id="letter-manager"
              label="Hiring manager (optional)"
              value={details.manager}
              onChange={update('manager')}
              maxLength={80}
            />
          </div>
          <TextField
            id="letter-experience"
            label="Relevant experience"
            hint="One or two sentences about work you can discuss in an interview"
            multiline
            rows={4}
            value={details.experience}
            onChange={update('experience')}
            maxLength={800}
          />
          <TextField
            id="letter-motivation"
            label="Why this job"
            hint="What interests you about this team or its work"
            multiline
            rows={4}
            value={details.motivation}
            onChange={update('motivation')}
            maxLength={800}
          />
        </div>

        <div className="letter-preview">
          <h3 className="visually-hidden">Letter preview</h3>
          <div className="letter-paper">
            {paragraphs.map((parts, index) => (
              <p key={index}>
                {parts.map((part, partIndex) =>
                  part.blank ? (
                    <span key={partIndex} className="letter-blank">
                      {part.text}
                    </span>
                  ) : (
                    part.text
                  ),
                )}
              </p>
            ))}
          </div>
          <div className="letter-actions">
            <button type="button" className="button button-secondary" onClick={handleCopy}>
              Copy letter
            </button>
            <p role="status">
              {copyStatus ||
                (blanks > 0
                  ? `${blanks} ${blanks === 1 ? 'blank' : 'blanks'} left to fill in`
                  : 'Check that every statement is true before sending.')}
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ==========================================================================
   11. Interview preparation
   ========================================================================== */

function InterviewPrep({ report }) {
  const questions = report.interviewQuestions
  const [filter, setFilter] = useState('All')
  const [practiced, setPracticed] = useState([])

  const types = ['All', ...new Set(questions.map((item) => item.type))]
  const visible = questions.filter((item) => filter === 'All' || item.type === filter)
  const practicedCount = questions.filter((item) => practiced.includes(item.id)).length

  const togglePracticed = (id) =>
    setPracticed((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )

  return (
    <section className="section container" id="interview" aria-labelledby="interview-title">
      <div className="section-head">
        <h2 id="interview-title">Interview preparation</h2>
        <p>
          {report.isExample && <ExampleTag>Example questions</ExampleTag>} Based on the{' '}
          {report.isExample ? 'fictional ' : ''}
          {report.jobTitle} report
        </p>
      </div>

      <div className="interview-toolbar">
        <div className="filters" role="group" aria-label="Filter questions by type">
          {types.map((type) => (
            <button
              key={type}
              type="button"
              className="filter"
              aria-pressed={filter === type}
              onClick={() => setFilter(type)}
            >
              {type}
            </button>
          ))}
        </div>
        <p role="status">
          {practicedCount} of {questions.length} practiced
        </p>
      </div>

      <ul className="questions">
        {visible.map((item) => (
          <li key={item.id}>
            <details>
              <summary>
                <span className="question-text">{item.question}</span>
                <span className="question-type">{item.type}</span>
                <span className="question-toggle">
                  <Icon name="plus" />
                </span>
              </summary>
              <div className="question-body">
                <div>
                  <h3>Why it may come up</h3>
                  <p>{item.reason}</p>
                </div>
                <div>
                  <h3>How to prepare</h3>
                  <p>{item.preparation}</p>
                </div>
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={practiced.includes(item.id)}
                    onChange={() => togglePracticed(item.id)}
                  />
                  I have practiced this answer
                </label>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ==========================================================================
   12. History
   Kept in React state only, so it disappears on refresh. Entries never hold
   the resume or the job description.
   ========================================================================== */

function History({ entries, onOpen, onRemove, onClear }) {
  const headingRef = useRef(null)

  const removeAndRefocus = (action) => {
    action()
    headingRef.current?.focus({ preventScroll: true })
  }

  return (
    <section className="section container" id="history" aria-labelledby="history-title">
      <div className="section-head">
        <h2 id="history-title" ref={headingRef} tabIndex={-1}>
          Analysis history
        </h2>
        <p>
  {USE_LIVE_API
    ? 'The latest 10 fictional demo reports are saved in this browser when storage is available. Reports may contain resume excerpts. You can remove or clear them anytime.'
    : 'This example history lasts until you refresh or close the tab.'}
</p>
      </div>

      {entries.length === 0 ? (
        <div className="history-empty">
          <p className="state-title">No history yet</p>
          <p>Each job you compare will be listed here.</p>
          <a className="button button-secondary" href="#analyze">
            Add your resume
          </a>
        </div>
      ) : (
        <>
          <ul className="history-list">
            {entries.map((entry) => (
              <li key={entry.id}>
                <div className="history-main">
                  <p className="history-title">{entry.jobTitle}</p>
                  <p>{entry.fileName}</p>
                </div>
                <p className="history-time">{entry.time}</p>
                <p className="history-result">
                  {entry.report.isExample ? (
                    <ExampleTag>{entry.isSample ? 'Example entry' : 'Example report shown'}</ExampleTag>
                  ) : (
                    `${entry.report.score}% estimated match`
                  )}
                </p>
                <div className="button-row">
                  <button
                    type="button"
                    className="button button-secondary button-small"
                    onClick={() => onOpen(entry)}
                    aria-label={`View report for ${entry.jobTitle}`}
                  >
                    View report
                  </button>
                  <button
                    type="button"
                    className="button button-quiet button-small"
                    onClick={() => removeAndRefocus(() => onRemove(entry.id))}
                    aria-label={`Remove ${entry.jobTitle} from history`}
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="button button-quiet history-clear"
            onClick={() => removeAndRefocus(onClear)}
          >
            Clear history
          </button>
        </>
      )}
    </section>
  )
}

/* ==========================================================================
   13. App
   ========================================================================== */

const SAMPLE_HISTORY = [
  {
    id: 'sample',
    isSample: true,
    jobTitle: EXAMPLE_REPORT.jobTitle,
    fileName: 'example-resume.pdf',
    time: 'Included with the demo',
    report: EXAMPLE_REPORT,
  },
]
const HISTORY_KEY = 'resumematch-demo-history-v1'

function getInitialHistory() {
  if (!USE_LIVE_API) return SAMPLE_HISTORY

  try {
    const saved = JSON.parse(
      localStorage.getItem(HISTORY_KEY) ?? 'null'
    )

    if (Array.isArray(saved)) {
      return saved.filter(entry =>
        entry &&
        typeof entry.id === 'string' &&
        typeof entry.jobTitle === 'string' &&
        typeof entry.fileName === 'string' &&
        typeof entry.time === 'string' &&
        entry.report &&
        typeof entry.report.score === 'number' &&
        Array.isArray(entry.report.matchedSkills) &&
        Array.isArray(entry.report.missingSkills) &&
        Array.isArray(entry.report.suggestions) &&
        Array.isArray(entry.report.interviewQuestions)
      ).slice(0, 10)
    }
  } catch {
    // Storage is unavailable or invalid.
  }

  return SAMPLE_HISTORY
}
export default function App() {
  const [theme, toggleTheme] = useTheme()
  const [jobTitle, setJobTitle] = useState('')
  const [request, setRequest] = useState({ status: 'idle' })
  const [report, setReport] = useState(EXAMPLE_REPORT)
  const [justRan, setJustRan] = useState(false)
  const [history, setHistory] = useState(getInitialHistory)
  const [announcement, setAnnouncement] = useState('')
    useEffect(() => {
    if (!USE_LIVE_API) return

    try {
      localStorage.setItem(
        HISTORY_KEY,
        JSON.stringify(history.slice(0, 10))
      )
    } catch {
      // History remains available in memory.
    }
  }, [history])

  const reportHeadingRef = useRef(null)
  const controllerRef = useRef(null)
  const lastInputRef = useRef(null)
  

  useEffect(() => {
    document.title = 'ResumeMatch AI: Resume Analyzer & Job Matcher'

    // A file dropped outside the upload area would otherwise replace the page.
    const preventNavigation = (event) => event.preventDefault()
    window.addEventListener('dragover', preventNavigation)
    window.addEventListener('drop', preventNavigation)
    return () => {
      window.removeEventListener('dragover', preventNavigation)
      window.removeEventListener('drop', preventNavigation)
      controllerRef.current?.abort()
    }
  }, [])

  const showReportSection = useCallback(() => {
    reportHeadingRef.current?.focus({ preventScroll: true })
    document.getElementById('report')?.scrollIntoView()
  }, [])

  const runAnalysis = useCallback(
    async (input) => {
      controllerRef.current?.abort()
      const controller = new AbortController()
      controllerRef.current = controller
      lastInputRef.current = input

      setRequest({ status: 'loading' })
      setAnnouncement(USE_LIVE_API ? 'Analyzing your resume' : 'Loading the example report')
      showReportSection()

      try {
        const result = await analyzeResume({ ...input, signal: controller.signal })
        if (controller.signal.aborted) return

        setReport(result)
        setJustRan(true)
        setHistory((current) => [
          {
            id: crypto.randomUUID(),
            jobTitle: input.jobTitle,
            fileName: input.file.name,
            time: new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }),
            report: result,
          },
          ...current,
        ])
        setRequest({ status: 'idle' })
        setAnnouncement(
          result.isExample
            ? 'Example report loaded. Your resume was not analyzed.'
            : 'Your report is ready.',
        )
      } catch (error) {
        if (controller.signal.aborted) return
        const message =
          error instanceof TypeError
            ? 'The server could not be reached. Check your connection and try again.'
            : error.message
        setRequest({ status: 'error', message })
        setAnnouncement('')
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null
      }
    },
    [showReportSection],
  )

  const handleCancel = () => {
    controllerRef.current?.abort()
    setRequest({ status: 'idle' })
    setAnnouncement('Cancelled')
    reportHeadingRef.current?.focus({ preventScroll: true })
  }

  const handleOpenEntry = (entry) => {
    controllerRef.current?.abort()
    setReport(entry.report)
    setJustRan(!entry.isSample)
    setRequest({ status: 'idle' })
    showReportSection()
  }

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <Header theme={theme} onToggleTheme={toggleTheme} />

      <main id="main" tabIndex={-1}>
        <Intro />
        <Analyzer
          jobTitle={jobTitle}
          onJobTitleChange={setJobTitle}
          isLoading={request.status === 'loading'}
          onAnalyze={runAnalysis}
        />
        <Report
          request={request}
          report={report}
          justRan={justRan}
          headingRef={reportHeadingRef}
          onCancel={handleCancel}
          onRetry={() => runAnalysis(lastInputRef.current)}
          onDismiss={() => {
            setRequest({ status: 'idle' })
            showReportSection()
          }}
        />
        <CoverLetter jobTitle={jobTitle} onJobTitleChange={setJobTitle} />
        <InterviewPrep key={report.id} report={report} />
        <History
          entries={history}
          onOpen={handleOpenEntry}
          onRemove={(id) => setHistory((current) => current.filter((entry) => entry.id !== id))}
          onClear={() => setHistory([])}
        />
      </main>

      <footer className="site-footer">
        <div className="container">
          <p>ResumeMatch AI is a portfolio project. All sample results are fictional.</p>
          <a href="#top">Back to top</a>
        </div>
      </footer>

      <p className="visually-hidden" role="status">
        {announcement}
      </p>
    </>
  )
}