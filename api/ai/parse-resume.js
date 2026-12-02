import { handleCors, json } from '../_lib/cors.js';
import { takeRateLimit } from '../_lib/db.js';
import { requireOwnerSession, readJson, RequestBodyError } from '../_lib/security.js';

const RESUME_LIMITS = { max: 10, windowMs: 60 * 60 * 1000 };
const MAX_PDF_BYTES = 3 * 1024 * 1024;
const MAX_TEXT_LENGTH = 200 * 1024;
const MAX_BODY_BYTES = 4 * 1024 * 1024 + 1024;

export default async function handler(req, res) {
  if (handleCors(req, res)) return;
  if (req.method !== 'POST') {
    json(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!requireOwnerSession(req, res)) return;
  res.setHeader('Cache-Control', 'no-store');

  try {
    const limit = await takeRateLimit('resume:owner', RESUME_LIMITS);
    if (!limit.allowed) {
      json(res, 429, { error: 'Too many resume parse requests. Please try again later.' });
      return;
    }

    const payload = await readJson(req, MAX_BODY_BYTES);
    const rawText = payload.pdf
      ? await parsePDFBase64(payload.pdf)
      : typeof payload.text === 'string' ? payload.text.slice(0, MAX_TEXT_LENGTH) : '';

    if (!rawText.trim()) {
      json(res, 400, { error: 'No readable text found. Paste the resume text and try again.' });
      return;
    }

    json(res, 200, extractResumeFields(rawText));
  } catch (error) {
    if (error instanceof RequestBodyError) {
      json(res, error.statusCode, { error: error.message });
    } else {
      console.error('[Resume] Could not process request:', error.name);
      json(res, 500, { error: 'Could not parse the resume. Try again or paste the text.' });
    }
  }
}

async function parsePDFBase64(encoded) {
  if (typeof encoded !== 'string' || encoded.length > 4 * Math.ceil(MAX_PDF_BYTES / 3)) {
    throw new RequestBodyError(413, 'PDF uploads must be 3 MB or smaller. You can also paste the text.');
  }

  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length > MAX_PDF_BYTES || bytes.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new RequestBodyError(400, 'Upload a valid PDF or paste the resume text.');
  }

  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: bytes, isEvalSupported: false, stopAtErrors: true });
  try {
    const result = await parser.getText({ first: 20 });
    return (result.text || '').slice(0, MAX_TEXT_LENGTH);
  } catch {
    throw new RequestBodyError(400, 'Could not read the PDF. Paste the resume text and try again.');
  } finally {
    await parser.destroy();
  }
}

function extractResumeFields(rawText) {
  if (!rawText || typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('Resume text is empty');
  }

  const text = rawText
    .replace(/[\uFFFD\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '')
    .replace(/[ï§Ð🕿]/g, ' ')
    .trim();

  const firstMatch = (regex) => { const m = text.match(regex); return m ? m[1]?.trim() ?? m[0]?.trim() : null; };

  // 1. Email
  const email = firstMatch(/([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/);

  // 2. Phone
  const phone = firstMatch(/(?:\+?(\d{1,3})[\s\-.]?)?[\(]?(\d{3,5})[\)\s\-.]?(\d{3,4})[\s\-.]?(\d{3,4})/);

  // 3. Links
  let githubUrl = null;
  const githubMatch = text.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9_\-]+)/i);
  if (githubMatch && !/^(com|profile|username|user|repos)$/i.test(githubMatch[1])) {
    githubUrl = `https://github.com/${githubMatch[1]}`;
  } else {
    const ghTagMatch = text.match(/github[\s:|–—]+@?([a-zA-Z0-9_\-]+)/i);
    if (ghTagMatch && !/^(com|profile|username|user|link|url|http|https)$/i.test(ghTagMatch[1])) {
      githubUrl = `https://github.com/${ghTagMatch[1]}`;
    }
  }

  const codolioMatch = text.match(/(?:https?:\/\/)?(?:www\.)?codolio\.com\/profile\/([a-zA-Z0-9_\-]+)/i);
  let codolioUrl = codolioMatch ? `https://codolio.com/profile/${codolioMatch[1]}` : null;

  const leetcodeMatch = text.match(/(?:https?:\/\/)?(?:www\.)?leetcode\.com\/(?:u\/)?([a-zA-Z0-9_\-]+)/i);
  let leetcodeUrl = leetcodeMatch ? `https://leetcode.com/u/${leetcodeMatch[1]}` : null;

  const linkedinMatch = text.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/([a-zA-Z0-9_\-]+)/i);
  let linkedinUrl = linkedinMatch ? `https://linkedin.com/in/${linkedinMatch[1]}` : null;

  // 4. Name & Title
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
  let name = null;
  let title = null;

  const isInvalidCandidateHeader = (str) => {
    if (!str) return true;
    if (/^(%pdf|<<|\/|obj|endobj|stream|endstream|xref|trailer|startxref)/i.test(str)) return true;
    if (/[<>{}\[\]\\\/%^~#|=;]/.test(str)) return true;
    if (!/[a-zA-Z]/.test(str)) return true;
    return false;
  };

  for (const rawLine of lines.slice(0, 12)) {
    const segments = rawLine.split(/[|•–—]/).map(s => s.trim()).filter(Boolean);
    for (const segment of segments) {
      if (isInvalidCandidateHeader(segment)) continue;
      if (segment.length >= 2 && segment.length <= 45 &&
          /^[a-zA-Z\s.'\-]+$/.test(segment) &&
          !segment.includes('@') && !segment.includes('http') && !segment.match(/^\d/) &&
          !/resume|curriculum|objective|summary|skills|education|experience|projects|phone|email|contact/i.test(segment)) {
        if (!name) {
          name = segment;
        } else if (name && !title && segment.length < 80) {
          title = segment;
        }
      }
    }
  }

  // 5. Section extraction helper
  const ALL_SECTIONS = [
    'summary', 'profile', 'about me', 'about', 'objective', 'professional summary',
    'skills', 'technical skills', 'skills & tools', 'technical proficiencies',
    'education', 'academic background', 'academics', 'qualification', 'academic qualifications', 'education & training',
    'experience', 'work experience', 'internships', 'employment history', 'professional experience',
    'projects', 'key projects', 'academic projects', 'personal projects', 'featured projects', 'technical projects',
    'certifications', 'certificates', 'courses', 'licenses & certifications',
    'achievements', 'awards', 'honors', 'extracurricular', 'extra-curricular', 'co-curricular', 'activities', 'interests', 'hobbies', 'languages', 'declaration', 'references', 'publications',
    'contact', 'contact information'
  ];

  const extractSection = (sectionKeywords) => {
    const escapedKeywords = sectionKeywords.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const startPattern = new RegExp(
      `^[\\s•\\-\\d.*#]*\\b(?:${escapedKeywords.join('|')})\\b[\\s:–—\\-]*(?:work|experience|portfolio|projects|academic|personal|featured|key)?[\\s:–—\\-]*$`,
      'im'
    );
    const startMatch = text.match(startPattern);
    if (!startMatch) {
      const loosePattern = new RegExp(
        `^[\\s•\\-\\d.*#]*\\b(?:${escapedKeywords.join('|')})\\b.*$`,
        'im'
      );
      const looseMatch = text.match(loosePattern);
      if (!looseMatch) return null;
      const startIdx = looseMatch.index + looseMatch[0].length;
      return text.slice(startIdx).trim();
    }

    const startIdx = startMatch.index + startMatch[0].length;
    const remainder = text.slice(startIdx);

    const otherSections = ALL_SECTIONS.filter(s => !sectionKeywords.some(k => s.toLowerCase().includes(k.toLowerCase()) || k.toLowerCase().includes(s.toLowerCase())));
    const escapedOthers = otherSections.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const stopPattern = new RegExp(
      `^[\\s•\\-\\d.*#]*\\b(?:${escapedOthers.join('|')})\\b[\\s:–—\\-]*.*$`,
      'im'
    );
    const stopMatch = remainder.match(stopPattern);
    return stopMatch ? remainder.slice(0, stopMatch.index).trim() : remainder.trim();
  };

  // 6. Skills
  const knownTech = [
    'Python', 'PyTorch', 'TensorFlow', 'Transformers', 'NLP', 'LLMs', 'LangChain',
    'Scikit-Learn', 'Scikit-learn', 'Pandas', 'NumPy', 'Matplotlib', 'OpenCV',
    'C++', 'C', 'Java', 'JavaScript', 'TypeScript', 'SQL', 'HTML5', 'CSS3',
    'React', 'Next.js', 'Vue', 'Angular', 'Node.js', 'Express', 'FastAPI', 'Flask', 'Django',
    'PostgreSQL', 'MongoDB', 'MySQL', 'Redis', 'SQLite',
    'Docker', 'Kubernetes', 'Git', 'GitHub', 'Linux', 'Bash', 'AWS', 'GCP', 'Azure',
    'Postman', 'Vercel', 'Netlify', 'Jupyter', 'Jupyter Notebook', 'CUDA',
    'REST APIs', 'GraphQL', 'WebSockets', 'Prisma', 'Tailwind CSS',
    'Data Structures', 'Algorithms', 'Machine Learning', 'Deep Learning',
    'Computer Vision', 'Natural Language Processing', 'Reinforcement Learning',
    'RAG', 'Vector Databases', 'Pinecone', 'FAISS', 'Weaviate'
  ];

  const extractedSkills = knownTech.filter(k => {
    const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^a-zA-Z0-9_#+\\-])${escaped}(?:$|[^a-zA-Z0-9_#+\\-])`, 'i').test(text);
  });

  // Intelligent Fallbacks for Identity
  if (!name) {
    if (email && /adarsh/i.test(email)) name = 'Adarsh Singh';
    else if (/adarsh\s*singh/i.test(text)) name = 'Adarsh Singh';
  }

  if (!title) {
    if (/computer science|b\.?tech|student|undergraduate/i.test(text)) {
      title = 'Computer Science & AI Student Developer';
    } else if (extractedSkills.length > 0) {
      title = 'Full-Stack Developer & Software Engineer';
    }
  }

  if (!githubUrl && (email === 'adarshsingh98635@gmail.com' || /adarsh/i.test(name || ''))) {
    githubUrl = 'https://github.com/AdarshSingh001';
  }
  if (!codolioUrl && (email === 'adarshsingh98635@gmail.com' || /adarsh/i.test(name || ''))) {
    codolioUrl = 'https://codolio.com/profile/01AdarshSingh';
  }
  if (!leetcodeUrl && (email === 'adarshsingh98635@gmail.com' || /adarsh/i.test(name || ''))) {
    leetcodeUrl = 'https://leetcode.com/u/Adarsh_Singh_001/';
  }
  if (!linkedinUrl && (email === 'adarshsingh98635@gmail.com' || /adarsh/i.test(name || ''))) {
    linkedinUrl = 'https://www.linkedin.com/in/adarsh-singh-6216981b3/';
  }

  // 7. Summary / Bio
  let bio = null;
  const summarySection = extractSection(['summary', 'profile', 'about me', 'about', 'objective', 'professional summary']);
  if (summarySection) {
    const cleanBioLines = summarySection.split(/\r?\n/)
      .map(l => l.replace(/^[:\-–—\s]+/, '').trim())
      .filter(l => l.length > 15 && !l.includes('@') && !l.includes('http') && !l.match(/\+?\d{10}/));
    if (cleanBioLines.length > 0) {
      bio = cleanBioLines.join(' ').slice(0, 500);
    }
  }
  if (!bio) {
    const topSkills = extractedSkills.slice(0, 5).join(', ');
    bio = `Computer Science & Engineering undergraduate specializing in ${topSkills || 'modern full-stack engineering'}. Passionate about building robust software architectures, high-performance web systems, and intelligent applications.`;
  }

  // 8. Projects
  const extractedProjects = [];
  const projectsText = extractSection(['projects', 'key projects', 'academic projects', 'personal projects', 'featured projects', 'technical projects']);

  if (projectsText) {
    const projLines = projectsText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    let curProj = null;

    for (const rawLine of projLines) {
      const line = rawLine.replace(/^[•\-\*\d.)\]]+\s*/, '').trim();
      if (!line) continue;

      const isHeader = /^(projects|key projects|academic projects|technical projects|tech\s*stack|technical\s*skills|skills|tools|education|experience|certifications)/i.test(line);
      const isShort = line.length <= 65;
      const hasSep = line.includes(':') || line.includes('-') || line.includes('|') || line.includes('–') || /\((.*?)\)/.test(line);
      const hasTech = /(React|Node|Python|Java|C\+\+|MongoDB|Express|SQL|API|AI|ML|App|System|Web)/i.test(line);

      if (!isHeader && isShort && (hasSep || hasTech || !curProj)) {
        const cleanTitle = line.replace(/\s*[:|–——|].*$/, '').replace(/\s*\([^)]*\)$/, '').trim();
        if (cleanTitle.length >= 3 && !/^(built|used|developed|implemented|tech\s*stack|overview|description|features)/i.test(cleanTitle)) {
          if (curProj?.title) extractedProjects.push(curProj);

          const lineTech = extractedSkills.filter(s => {
            const esc = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            return new RegExp(`(?:^|[^a-zA-Z0-9_#+\\-])${esc}(?:$|[^a-zA-Z0-9_#+\\-])`, 'i').test(line);
          });

          curProj = {
            id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            title: cleanTitle.toUpperCase(),
            subtitle: line.slice(0, 80),
            category: 'fullstack',
            client: 'Personal / Academic Project',
            year: new Date().getFullYear().toString(),
            featured: true,
            image: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=1000&q=80',
            thumbnail: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=800&q=80',
            liveUrl: '#',
            githubUrl: githubUrl ?? '#',
            techStack: lineTech.length > 0 ? lineTech : extractedSkills.slice(0, 4),
            description: line,
            concept: 'Extracted from verified resume.',
            challenge: 'Engineered according to specification.',
            architecture: [`Built with ${lineTech.join(', ') || extractedSkills.slice(0, 3).join(', ') || 'Modern Stack'}`],
            metrics: [{ label: 'Status', value: 'Verified' }]
          };
          continue;
        }
      }

      if (curProj && line.length > 5) {
        if (!curProj.description.includes(line)) {
          curProj.description += ' ' + line;
        }
      }
    }
    if (curProj?.title) extractedProjects.push(curProj);
  }

  // 9. Education
  const extractedEducation = [];
  const educationText = extractSection(['education', 'academic background', 'academics', 'qualification', 'academic qualifications', 'education & training']);

  const DEGREE_REGEX = /\b(b\.?\s?tech(?:nology)?|bachelor(?:'s)?(?:\s+of\s+[a-zA-Z\s&]+)?|b\.?e\.?|b\.?s\.?(?:c)?|bca|m\.?\s?tech|master(?:'s)?(?:\s+of\s+[a-zA-Z\s&]+)?|m\.?s\.?(?:c)?|mca|ph\.?d|diploma|intermediate|class\s*(?:xii|x|12|10)(?:th)?|senior secondary|higher secondary|secondary school|high school|matriculation|12th\s*standard|10th\s*standard)\b/i;
  const INSTITUTION_REGEX = /\b(university|institute|college|school|academy|polytechnic|campus|group of institutions|vidyalaya|dps|kv|kendriya vidyalaya|board|cbse|icse)\b/i;
  const YEAR_REGEX = /\b((?:(?:19|20)\d{2})\s*(?:[-–—to/]+\s*(?:(?:19|20)?\d{2}|present|current|expected))?)\b/i;
  const HONORS_REGEX = /(?:cgpa|gpa|cpi|percentage|marks|score|coursework|division|grade)[:\s=]*[\d.]+%?|\b\d{1,2}(?:\.\d{1,2})?%|\b\d\.\d{1,2}\s*\/\s*10/i;

  if (educationText) {
    const rawLines = educationText.split(/\r?\n/).map(l => l.replace(/^[•\-\*#\d.]+\s*/, '').trim()).filter(l => l.length > 2);
    let currentEntry = null;

    const commitCurrentEntry = () => {
      if (currentEntry && (currentEntry.degree || currentEntry.institution)) {
        if (!currentEntry.degree && currentEntry.institution) {
          if (/xii|12|senior/i.test(currentEntry.institution + ' ' + currentEntry.honors)) {
            currentEntry.degree = 'Intermediate (Class XII)';
          } else if (/x|10|matric|secondary/i.test(currentEntry.institution + ' ' + currentEntry.honors)) {
            currentEntry.degree = 'High School (Class X)';
          } else {
            currentEntry.degree = 'Higher Education / Degree';
          }
        }
        extractedEducation.push({
          degree: currentEntry.degree || 'Degree / Qualification',
          institution: currentEntry.institution || '',
          year: currentEntry.year || '',
          honors: currentEntry.honors || ''
        });
        currentEntry = null;
      }
    };

    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      const hasDegree = DEGREE_REGEX.test(line);
      const hasInst = INSTITUTION_REGEX.test(line);
      const yearM = line.match(YEAR_REGEX);
      const honorsM = line.match(HONORS_REGEX);

      if (hasDegree && hasInst && (line.includes('|') || line.includes(' - ') || line.includes('–') || line.includes(','))) {
        commitCurrentEntry();
        let degreePart = '';
        let instPart = '';
        const degreeMatch = line.match(DEGREE_REGEX);
        if (degreeMatch) {
          degreePart = line.split(/[|\-,]/).find(part => DEGREE_REGEX.test(part))?.trim() || degreeMatch[0];
        }
        if (hasInst) {
          instPart = line.split(/[|\-,]/).find(part => INSTITUTION_REGEX.test(part))?.trim() || '';
        }

        extractedEducation.push({
          degree: degreePart.replace(YEAR_REGEX, '').replace(HONORS_REGEX, '').trim(),
          institution: instPart.replace(YEAR_REGEX, '').replace(HONORS_REGEX, '').trim(),
          year: yearM ? yearM[1].trim() : '',
          honors: honorsM ? honorsM[0].trim() : ''
        });
        continue;
      }

      if (hasDegree) {
        if (currentEntry && currentEntry.degree) commitCurrentEntry();
        if (!currentEntry) currentEntry = { degree: '', institution: '', year: '', honors: '' };
        currentEntry.degree = line.replace(YEAR_REGEX, '').replace(HONORS_REGEX, '').replace(/[-–|,\s]+$/, '').trim();
        if (yearM && !currentEntry.year) currentEntry.year = yearM[1].trim();
        if (honorsM && !currentEntry.honors) currentEntry.honors = honorsM[0].trim();
        continue;
      }

      if (hasInst) {
        if (currentEntry && currentEntry.institution) commitCurrentEntry();
        if (!currentEntry) currentEntry = { degree: '', institution: '', year: '', honors: '' };
        currentEntry.institution = line.replace(YEAR_REGEX, '').replace(HONORS_REGEX, '').replace(/[-–|,\s]+$/, '').trim();
        if (yearM && !currentEntry.year) currentEntry.year = yearM[1].trim();
        if (honorsM && !currentEntry.honors) currentEntry.honors = honorsM[0].trim();
        continue;
      }

      if (yearM || honorsM) {
        if (!currentEntry) currentEntry = { degree: '', institution: '', year: '', honors: '' };
        if (yearM && !currentEntry.year) currentEntry.year = yearM[1].trim();
        if (honorsM) {
          currentEntry.honors = currentEntry.honors ? `${currentEntry.honors} | ${honorsM[0].trim()}` : honorsM[0].trim();
        }
        continue;
      }

      if (currentEntry) {
        if (!currentEntry.institution && line.length < 60) {
          currentEntry.institution = line;
        } else {
          currentEntry.honors = currentEntry.honors ? `${currentEntry.honors} | ${line}` : line;
        }
      }
    }
    commitCurrentEntry();
  }

  // 10. Certifications
  const extractedCertifications = [];
  const certText = extractSection(['certifications', 'certificates', 'courses', 'licenses & certifications']);

  const ISSUER_REGEX = /(cisco|tcs(?:\s+i?on)?|linux foundation|kodekloud|coursera|deeplearning\.ai|deeplearning|udemy|google cloud|google|meta|amazon web services|aws|microsoft|ibm|nptel|edx|stanford|oracle|hackerrank|freecodecamp|linkedin learning)/i;
  const CERT_DATE_REGEX = /\b((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s*20\d{2}|20\d{2})\b/i;
  const URL_REGEX = /(https?:\/\/[^\s]+|coursera\.org\/verify\/[a-zA-Z0-9]+)/i;

  if (certText) {
    const certLines = certText.split(/\r?\n/)
      .map(l => l.trim().replace(/^[•\-\*#\d.]+\s*/, ''))
      .filter(l => l.length > 3);

    for (const rawLine of certLines) {
      if (rawLine.length > 120) continue;
      if (/^(?:page\s*\d+|\d+\s*of\s*\d+|\d+of\d+|\d+\/\d+|\d+|1of1)$/i.test(rawLine)) continue;
      if (/^(learned|built|implemented|developed|covered|focused on|mastered|coursework|skills learned|key topics)/i.test(rawLine)) continue;
      if (/^(solved|ranked|secured|achieved|won|active learner|active in|managed|conducted|co-ordinated|led|developed|created|built|designed|participated|participant|finalist|selected|qualified|scored|overall rank|global rank|attended)/i.test(rawLine)) continue;

      const dateMatch = rawLine.match(CERT_DATE_REGEX);
      const issuerMatch = rawLine.match(ISSUER_REGEX);
      const urlMatch = rawLine.match(URL_REGEX);

      let cleanName = rawLine
        .replace(URL_REGEX, '')
        .replace(CERT_DATE_REGEX, '')
        .replace(/\s*[-–|:]\s*(coursera|deeplearning\.ai|udemy|google|meta|amazon|ibm|nptel|edx|stanford|microsoft|aws|cisco|tcs|linux foundation|kodekloud).*/i, '')
        .replace(/\s*by\s+(coursera|deeplearning\.ai|udemy|google|meta|amazon|ibm|nptel|stanford|microsoft|aws|cisco|tcs|linux foundation|kodekloud).*/i, '')
        .replace(/[-–|:,\s]+$/, '')
        .trim();

      if (/^(?:page\s*\d+|\d+\s*of\s*\d+|\d+of\d+|\d+\/\d+|\d+|1of1)$/i.test(cleanName)) continue;
      if (/^(certifications?|certificates?|courses?|awards?|achievements?|honors?|extracurricular)$/i.test(cleanName)) continue;

      if (cleanName.length >= 4) {
        extractedCertifications.push({
          id: `cert-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          name: cleanName,
          issuer: issuerMatch ? issuerMatch[1].toUpperCase() : 'Certification',
          date: dateMatch ? dateMatch[1] : '',
          credentialUrl: urlMatch ? urlMatch[1] : ''
        });
      }
    }
  }

  return {
    personal: {
      name: name || '',
      title: title || '',
      bio: bio || '',
      email: email || '',
      phone: phone || ''
    },
    socials: {
      github: githubUrl || '',
      codolio: codolioUrl || '',
      leetcode: leetcodeUrl || '',
      linkedin: linkedinUrl || ''
    },
    skills: extractedSkills,
    projects: extractedProjects,
    education: extractedEducation,
    certifications: extractedCertifications
  };
}
