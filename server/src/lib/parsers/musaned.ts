import { resolveCandidateNationality, parseSalaryInfo } from '../cvHelpers';

export interface ExtractedMusanedData {
  passportNumber?: string;
  givenNames?: string;
  surname?: string;
  nationality?: string;
  issuingCountry?: string;
  job?: string;
  salary?: string;
  dateOfBirth?: string;
  religion?: string;
  maritalStatus?: string;
  phone?: string;
  gender?: string;
  dateOfExpiry?: string;
  dateOfIssue?: string;
  placeOfIssue?: string;
  placeOfBirth?: string;
  email?: string;
  educationLevel?: string;
  skills?: string;
  languages?: string;
  height?: string;
  weight?: string;
  numberOfChildren?: string;
  city?: string;
  address?: string;
  emergencyContactName?: string;
  emergencyContactRelation?: string;
  emergencyContactPhone?: string;
  emergencyContactAddress?: string;
  workExperience?: Array<{ experienceStatus: string; country: string; yearsOfExperience: string }>;
}

export function parseMusanedText(text: string): ExtractedMusanedData {
  const data: ExtractedMusanedData = {};

  // PDF text has NO spaces between values and the next label.
  // Example: "JEMALID number:", "MarriedReligion:", "House MaidMobile:"
  // We must insert spaces before known labels to separate them.
  
  const labelsToSeparate = [
    'ID number', 'DoB', 'Gender', 'Marital status', 'Religion', 
    'Job', 'Monthly Salary', 'Monthly salary', 'Expected Salary', 'Expected salary',
    'Basic Salary', 'Basic salary', 'Agreed Salary', 'Agreed salary', 'Net Salary', 'Salary', 'Wage',
    'Mobile', 'Skills', 'Education level', 'E-Mail', 
    'Languages', 'Height', 'Weight', 'Number of Children', 'Passport No', 
    'Expiration date', 'Issue date', 'Issue place', 'Place of Issue', 'Passport Issue Place',
    'Country', 'City', 'Address', 'Name', 'Kinship', 'Place of birth', 'Place of Birth', 'Birth place', 'Birth Place',
    'Mobile No', 'Address Information', 'Emergency Contact',
    'Passport Information', 'Personal Information', 'First Name', 'Last Name', 'Surname', 'Given Names',
    'Work Experience', 'Years of Experience', 'Years of experience', 'Experience Country', 'Years of Service',
    'Contract Period', 'Contract period'
  ];

  let normalized = text.replace(/[\r\n]+/g, ' ');
  
  // Insert a space before each known label so values are cleanly separated
  for (const label of labelsToSeparate) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Match the label optionally followed by a colon
    if (label.toLowerCase() === 'salary') {
      normalized = normalized.replace(/(?<!^)(?<!(?:Monthly|Expected|Basic|Agreed|Net)\s)(?=Salary:?)/gi, ' ');
    } else {
      normalized = normalized.replace(new RegExp(`(?<!^)(?=${escaped}:?)`, 'gi'), ' ');
    }
  }
  
  // Collapse extra spaces
  normalized = normalized.replace(/\s+/g, ' ').trim();

  // Build lookahead dynamically
  const nextLabelPattern = labelsToSeparate.map(l => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':?').join('|');

  // Helper to extract values following a specific label.
  const extract = (label: string | RegExp) => {
    let source = '';
    if (label instanceof RegExp) {
      source = label.source;
    } else {
      source = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
    const regex = new RegExp(`${source}:?\\s*(.*?)(?=\\s+(?:${nextLabelPattern})|$)`, 'i');
    const match = normalized.match(regex);
    return match && match[1] ? match[1].trim() : undefined;
  };

  // Passport Number
  const passportRaw = extract(/(?:Passport No|ID number|Passport Number)/i);
  data.passportNumber = passportRaw ? passportRaw.replace(/[^A-Z0-9]/gi, '').toUpperCase() : undefined;

  // ── Name Parsing (Step-by-step) ──
  const cleanText = (t: string) => t.replace(/[^a-zA-Z\s]/g, '');
  const normalizeName = (name: string) => name.trim().replace(/\s+/g, ' ');
  const splitName = (fullName: string) => fullName.split(' ');

  const parseName = (fullName: string) => {
    const clean = normalizeName(cleanText(fullName));
    const parts = splitName(clean);

    let givenNames = '';
    let surname = '';

    if (parts.length === 1) {
      givenNames = parts[0];
    } else if (parts.length >= 2) {
      surname = parts[0];
      givenNames = parts.slice(1).join(' ');
    }

    return { givenNames, surname };
  };

  // Smart Detection: If CV has First Name / Last Name
  const firstName = extract(/(?:First Name|Given Names)/i);
  const lastName = extract(/(?:Last Name|Surname)/i);

  if (firstName && lastName) {
    data.givenNames = normalizeName(cleanText(firstName));
    data.surname = normalizeName(cleanText(lastName));
  } else {
    const nameStr = extract(/(?:Name|Full Name)/i);
    if (nameStr) {
      const { givenNames, surname } = parseName(nameStr);
      data.givenNames = givenNames;
      data.surname = surname;
    }
  }

  // Job
  data.job = extract(/(?:Job|Occupation|Designation)/i);

  // Salary (supports "Salary: 1000", "Monthly Salary: 1,200.00 SAR", "Salary (SAR): 1000", bilingual labels, Arabic digits)
  const salaryRegex =
    /(?:Monthly\s+Salary|Expected\s+Salary|Basic\s+Salary|Agreed\s+Salary|Net\s+Salary|Salary|Wage|الراتب\s+الشهري|الراتب)(?:\s*\/\s*(?:Monthly\s+Salary|Salary|الراتب(?:\s+الشهري)?))?(?:\s*\([^)]{1,15}\))?\s*:?\s*((?:(?:SAR|SR|S\.R\.?|RIYALS?|USD|\$|ريال(?:\s*سعودي)?)\s*)?(?:[\d٠-٩۰-۹]{1,3}(?:,[\d٠-٩۰-۹]{3})+|[\d٠-٩۰-۹]+)(?:\.[\d٠-٩۰-۹]{1,2})?(?:\s*(?:SAR|SR|S\.R\.?|RIYALS?|USD|\$|ريال(?:\s*سعودي)?))?)/i;
  const salaryMatch = normalized.match(salaryRegex);
  if (salaryMatch && salaryMatch[1]) {
    const parsedSalary = parseSalaryInfo(salaryMatch[1]);
    if (parsedSalary.amount !== null && parsedSalary.amount < 1000000) {
      const formattedAmount = Number.isInteger(parsedSalary.amount)
        ? parsedSalary.amount.toLocaleString('en-US')
        : parsedSalary.amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      data.salary = parsedSalary.rawCurrency
        ? `${formattedAmount} ${parsedSalary.rawCurrency}`
        : formattedAmount;
    }
  }

  // Religion
  data.religion = extract(/(?:Religion|Sect)/i);

  // Marital Status
  data.maritalStatus = extract(/(?:Marital status|Marital Status|Marriage Status)/i);

  // Date of Birth
  const dobRaw = extract(/(?:DoB|Date of birth|Date of Birth)/i);
  if (dobRaw) {
    const dateMatch = dobRaw.match(/(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}[-/]\d{2}[-/]\d{2})/);
    data.dateOfBirth = dateMatch ? dateMatch[1] : dobRaw;
  }

  // Phone / Mobile
  data.phone = extract(/(?:Mobile|Phone|Telephone|Contact Number)/i);

  // Gender
  data.gender = extract(/(?:Gender|Sex)/i);

  // Expiration Date
  const doeRaw = extract(/(?:Expiration date|Expiry Date|Date of Expiry|Expiration Date)/i);
  if (doeRaw) {
    const dateMatch = doeRaw.match(/(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}[-/]\d{2}[-/]\d{2})/);
    data.dateOfExpiry = dateMatch ? dateMatch[1] : doeRaw;
  }

  // Issue Date
  const doiRaw = extract(/(?:Issue date|Date of Issue|Issue Date)/i);
  if (doiRaw) {
    const dateMatch = doiRaw.match(/(\d{2}[-/]\d{2}[-/]\d{4}|\d{4}[-/]\d{2}[-/]\d{2})/);
    data.dateOfIssue = dateMatch ? dateMatch[1] : doiRaw;
  }

  // Issue Place / Issuing Country
  data.placeOfIssue = extract(/(?:Issue place|Place of Issue|Issuing Country|Passport Issue Place)/i);
  data.issuingCountry = data.placeOfIssue;

  // Place of Birth
  data.placeOfBirth = extract(/(?:Place of birth|Birth place|Place of Birth|Birth Place)/i);

  // Address Country
  const addressCountry = extract(/(?:Address Information\s+Country|Country(?=\s+City|\s+Address))/i) || extract(/Country/i);

  // Nationality (derived from Country of address)
  data.nationality = resolveCandidateNationality({
    country: addressCountry,
    issuingCountry: data.issuingCountry,
    placeOfBirth: data.placeOfBirth,
    nationality: extract(/Nationality/i),
  });

  // Email
  data.email = extract(/(?:E-Mail|Email|E Mail)/i);

  // Education Level
  data.educationLevel = extract(/(?:Education level|Education Level|Education)/i);

  // Height
  data.height = extract(/(?:Height)/i);

  // Weight
  data.weight = extract(/(?:Weight)/i);

  // Languages
  data.languages = extract(/(?:Languages|Language)/i);

  // Skills
  data.skills = extract(/(?:Skills|Skill)/i);

  // Number of Children
  data.numberOfChildren = extract(/(?:Number of Children|No of Children|Children)/i);

  // City
  data.city = extract(/(?:City)/i);

  // Address
  data.address = extract(/(?:Address(?!\s+Information))/i);

  // Emergency Contact
  data.emergencyContactName = extract(/(?:Emergency Contact Name|Emergency Contact Name:)/i) || extract(/Emergency Contact\s+Name/i);
  data.emergencyContactRelation = extract(/(?:Kinship|Relationship)/i);
  data.emergencyContactPhone = extract(/(?:Mobile No|Emergency Contact Phone|Emergency Phone)/i);
  
  // Emergency Address
  const emergencyAddrRaw = extract(/(?:Emergency Contact Address|Emergency Address)/i);
  if (emergencyAddrRaw) {
    data.emergencyContactAddress = emergencyAddrRaw;
  } else {
    // Fallback if address is inside the mobile No block
    const mobAddressMatch = normalized.match(/Mobile No:\s*[\+\d]+\s+Address:\s*(.*?)(?=\s+(?:${nextLabelPattern})|$)/i);
    if (mobAddressMatch && mobAddressMatch[1]) {
      data.emergencyContactAddress = mobAddressMatch[1].trim();
    }
  }

  // ── Work Experience Extraction ──
  let expCountry = extract(/(?:Work Experience\s+Country|Experience Country|Work Experience:?\s*Country)/i);
  let expYears = extract(/(?:Years of Experience|Years of experience|Experience Years|Years of Service)/i);

  if (!expCountry || !expYears) {
    const workMatch = normalized.match(/Work Experience[\s\S]*?(?:Country:?\s*([A-Za-z\s]+?))?\s*(?:Years of Experience:?\s*(\d+))?/i);
    if (workMatch) {
      if (!expCountry && workMatch[1]) expCountry = workMatch[1].trim();
      if (!expYears && workMatch[2]) expYears = workMatch[2].trim();
    }
  }

  if (!expCountry) {
    const countryMatch = normalized.match(/Work Experience[\s\S]*?Country:?\s*([A-Za-z\s]+?)(?=\s+(?:Years of Experience|ID number|DoB|Gender|Marital|Religion|Job|Monthly Salary|Expected Salary|Basic Salary|Salary|Wage|Mobile|Skills|Education|E-Mail|Languages|Height|Weight|Number of Children|Passport)|$)/i);
    if (countryMatch && countryMatch[1]) {
      expCountry = countryMatch[1].trim();
    }
  }

  if (!expYears) {
    const yearsMatch = normalized.match(/(?:Years of Experience|Years of experience|Experience Years):\s*(\d+)/i);
    if (yearsMatch && yearsMatch[1]) {
      expYears = yearsMatch[1].trim();
    }
  }

  if (expCountry || (expYears && expYears !== '0')) {
    data.workExperience = [{
      experienceStatus: 'Have experience',
      country: expCountry ? expCountry.toUpperCase() : '',
      yearsOfExperience: expYears || '1',
    }];
  } else {
    data.workExperience = [{
      experienceStatus: 'New',
      country: '',
      yearsOfExperience: '0',
    }];
  }

  return data;
}
