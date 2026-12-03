/**
 * AuraMD Deterministic Rule-Based Pharmaceutical Matching Engine
 * 
 * Maps generic International Nonproprietary Names (INN) and salts to
 * official Pakistan DRAP (Drug Regulatory Authority of Pakistan) registered
 * brands and common international brand equivalents.
 * 
 * 100% deterministic, sub-millisecond execution, zero LLM hallucination.
 */

export interface BrandInfo {
  brandName: string;
  manufacturer: string;
  dosageForms: string[];
  strengths: string[];
  isPakistanDrap: boolean;
}

export interface GenericDrugRecord {
  inn: string;
  saltVariants: string[];
  therapeuticClass: string;
  primaryIndications: string[];
  standardRoutes: string[];
  availableStrengths: string[];
  pakistanDrapBrands: BrandInfo[];
  internationalBrands: BrandInfo[];
  clinicalCautions: string[];
  highRiskCategory?: 'Anticoagulant' | 'Insulin' | 'Opioid' | 'Narrow Therapeutic Index' | 'Renal Dose Adjustment Required';
}

export interface PharmaMatchResult {
  query: string;
  matched: boolean;
  genericInn?: string;
  saltMatched?: string;
  therapeuticClass?: string;
  matchedStrength?: string;
  pakistanBrands: BrandInfo[];
  internationalBrands: BrandInfo[];
  clinicalCautions: string[];
  highRiskCategory?: string;
}

// Curated formulary covering emergency medicine, internal medicine, critical care, DKA, cardiology, sepsis
export const PHARMA_FORMULARY: GenericDrugRecord[] = [
  // ENDOCRINE & DIABETIC EMERGENCIES (DKA/HHS)
  {
    inn: "Insulin Regular (Human)",
    saltVariants: ["regular insulin", "human insulin regular", "soluble insulin", "neutral insulin", "short acting insulin"],
    therapeuticClass: "Antidiabetic / Short-Acting Human Insulin",
    primaryIndications: ["Diabetic Ketoacidosis (DKA)", "Hyperosmolar Hyperglycemic State (HHS)", "Severe Hyperkalemia", "Perioperative Glycemic Control"],
    standardRoutes: ["IV Infusion", "Subcutaneous", "IM"],
    availableStrengths: ["100 IU/mL"],
    highRiskCategory: "Insulin",
    pakistanDrapBrands: [
      { brandName: "Humulin R", manufacturer: "Eli Lilly / Searle", dosageForms: ["Vial 10mL", "Cartridge"], strengths: ["100 IU/mL"], isPakistanDrap: true },
      { brandName: "Actrapid", manufacturer: "Novo Nordisk", dosageForms: ["Vial 10mL", "Penfill"], strengths: ["100 IU/mL"], isPakistanDrap: true },
      { brandName: "Insulatard / Mixtard Component", manufacturer: "Novo Nordisk", dosageForms: ["Vial 10mL"], strengths: ["100 IU/mL"], isPakistanDrap: true },
      { brandName: "Insuget R", manufacturer: "Getz Pharma", dosageForms: ["Vial 10mL"], strengths: ["100 IU/mL"], isPakistanDrap: true },
      { brandName: "Gensulin R", manufacturer: "Bioton / Highnoon", dosageForms: ["Vial 10mL"], strengths: ["100 IU/mL"], isPakistanDrap: true }
    ],
    internationalBrands: [
      { brandName: "Humulin R", manufacturer: "Eli Lilly", dosageForms: ["Vial 10mL"], strengths: ["100 IU/mL"], isPakistanDrap: false },
      { brandName: "Novolin R", manufacturer: "Novo Nordisk", dosageForms: ["Vial 10mL"], strengths: ["100 IU/mL"], isPakistanDrap: false }
    ],
    clinicalCautions: [
      "In DKA: Always check serum Potassium before starting insulin infusion (K+ must be > 3.3 mEq/L).",
      "Do not give bolus insulin if K+ is low (<3.3 mEq/L); replete potassium first.",
      "Hourly blood glucose monitoring required during active IV infusion."
    ]
  },
  {
    inn: "Empagliflozin",
    saltVariants: ["empagliflozin"],
    therapeuticClass: "SGLT2 Inhibitor / Antidiabetic / Cardiorenal Protective",
    primaryIndications: ["Type 2 Diabetes Mellitus", "Heart Failure (HFrEF/HFpEF)", "Chronic Kidney Disease"],
    standardRoutes: ["Oral"],
    availableStrengths: ["10mg", "25mg"],
    pakistanDrapBrands: [
      { brandName: "Jardiance", manufacturer: "Boehringer Ingelheim / Barrett Hodgson", dosageForms: ["Film-coated Tablet"], strengths: ["10mg", "25mg"], isPakistanDrap: true },
      { brandName: "Empa", manufacturer: "Getz Pharma", dosageForms: ["Film-coated Tablet"], strengths: ["10mg", "25mg"], isPakistanDrap: true },
      { brandName: "Empaglim", manufacturer: "Searle Company Ltd", dosageForms: ["Film-coated Tablet"], strengths: ["10mg", "25mg"], isPakistanDrap: true },
      { brandName: "Gliflo", manufacturer: "Highnoon Laboratories", dosageForms: ["Tablet"], strengths: ["10mg", "25mg"], isPakistanDrap: true },
      { brandName: "Emparoc", manufacturer: "PharmEvo", dosageForms: ["Tablet"], strengths: ["10mg", "25mg"], isPakistanDrap: true }
    ],
    internationalBrands: [
      { brandName: "Jardiance", manufacturer: "Boehringer Ingelheim", dosageForms: ["Tablet"], strengths: ["10mg", "25mg"], isPakistanDrap: false }
    ],
    clinicalCautions: [
      "Risk of Euglycemic DKA (euDKA): Withhold 3-4 days before scheduled major surgery or during acute severe illness/starvation.",
      "Advise patient on genital hygiene to prevent mycotic genital infections and Fournier gangrene.",
      "Assess volume status before initiation in elderly or patients on loop diuretics."
    ]
  },
  {
    inn: "Metformin",
    saltVariants: ["metformin", "metformin hydrochloride", "metformin hcl"],
    therapeuticClass: "Biguanide Antidiabetic",
    primaryIndications: ["Type 2 Diabetes Mellitus (First-Line)", "PCOS Insulin Resistance", "Prediabetes"],
    standardRoutes: ["Oral"],
    availableStrengths: ["500mg", "850mg", "1000mg"],
    pakistanDrapBrands: [
      { brandName: "Glucophage", manufacturer: "Merck / Martin Dow", dosageForms: ["Tablet", "XR Tablet"], strengths: ["500mg", "850mg", "1000mg"], isPakistanDrap: true },
      { brandName: "Neodipar", manufacturer: "Sanofi Aventis Pakistan", dosageForms: ["Tablet"], strengths: ["500mg", "850mg"], isPakistanDrap: true },
      { brandName: "Formet", manufacturer: "Getz Pharma", dosageForms: ["Tablet", "SR Tablet"], strengths: ["500mg", "850mg", "1000mg"], isPakistanDrap: true },
      { brandName: "Metfor", manufacturer: "Searle", dosageForms: ["Tablet"], strengths: ["500mg", "850mg"], isPakistanDrap: true }
    ],
    internationalBrands: [
      { brandName: "Glucophage", manufacturer: "Merck", dosageForms: ["Tablet"], strengths: ["500mg", "850mg", "1000mg"], isPakistanDrap: false },
      { brandName: "Fortamet", manufacturer: "Andrx", dosageForms: ["Extended Release"], strengths: ["500mg", "1000mg"], isPakistanDrap: false }
    ],
    clinicalCautions: [
      "CONTRAINDICATED in acute DKA, sepsis, severe hypoxia, or acute metabolic acidosis (risk of fatal Lactic Acidosis).",
      "Dose adjustment required when eGFR 30-44 mL/min/1.73m²; CONTRAINDICATED when eGFR < 30 mL/min/1.73m².",
      "Temporarily discontinue prior to iodinated contrast radiological procedures."
    ],
    highRiskCategory: "Renal Dose Adjustment Required"
  },

  // CARDIOVASCULAR & ANTIHYPERTENSIVES
  {
    inn: "Candesartan",
    saltVariants: ["candesartan", "candesartan cilexetil"],
    therapeuticClass: "Angiotensin II Receptor Blocker (ARB)",
    primaryIndications: ["Essential Hypertension", "Heart Failure with Reduced Ejection Fraction (HFrEF)", "Diabetic Nephropathy"],
    standardRoutes: ["Oral"],
    availableStrengths: ["4mg", "8mg", "16mg", "32mg"],
    pakistanDrapBrands: [
      { brandName: "Atacand", manufacturer: "AstraZeneca / Getz", dosageForms: ["Tablet"], strengths: ["8mg", "16mg"], isPakistanDrap: true },
      { brandName: "Cande", manufacturer: "Getz Pharma", dosageForms: ["Tablet"], strengths: ["4mg", "8mg", "16mg"], isPakistanDrap: true },
      { brandName: "Cansart", manufacturer: "Searle", dosageForms: ["Tablet"], strengths: ["8mg", "16mg"], isPakistanDrap: true },
      { brandName: "Candepress", manufacturer: "PharmEvo", dosageForms: ["Tablet"], strengths: ["8mg", "16mg"], isPakistanDrap: true }
    ],
    internationalBrands: [
      { brandName: "Atacand", manufacturer: "AstraZeneca", dosageForms: ["Tablet"], strengths: ["8mg", "16mg", "32mg"], isPakistanDrap: false }
    ],
    clinicalCautions: [
      "Monitor serum potassium and creatinine within 1-2 weeks of initiation or dose escalation.",
      "Strictly teratogenic (pregnancy category D/X): Discontinue immediately if pregnancy is detected.",
      "Avoid dual renin-angiotensin blockade (do not combine with ACE inhibitors or Aliskiren)."
    ]
  },
  {
    inn: "Amlodipine",
    saltVariants: ["amlodipine", "amlodipine besylate", "amlodipine maleate"],
    therapeuticClass: "Dihydropyridine Calcium Channel Blocker",
    primaryIndications: ["Essential Hypertension", "Chronic Stable Angina", "Vasospastic (Prinzmetal) Angina"],
    standardRoutes: ["Oral"],
    availableStrengths: ["5mg", "10mg"],
    pakistanDrapBrands: [
      { brandName: "Norvasc", manufacturer: "Pfizer Pakistan", dosageForms: ["Tablet"], strengths: ["5mg", "10mg"], isPakistanDrap: true },
      { brandName: "Amcard", manufacturer: "Getz Pharma", dosageForms: ["Tablet"], strengths: ["5mg", "10mg"], isPakistanDrap: true },
      { brandName: "Lodipine", manufacturer: "Searle", dosageForms: ["Tablet"], strengths: ["5mg", "10mg"], isPakistanDrap: true },
      { brandName: "Amvaz", manufacturer: "Highnoon", dosageForms: ["Tablet"], strengths: ["5mg", "10mg"], isPakistanDrap: true }
    ],
    internationalBrands: [
      { brandName: "Norvasc", manufacturer: "Pfizer", dosageForms: ["Tablet"], strengths: ["5mg", "10mg"], isPakistanDrap: false },
      { brandName: "Katerzia", manufacturer: "Azurity", dosageForms: ["Oral Suspension"], strengths: ["1mg/mL"], isPakistanDrap: false }
    ],
    clinicalCautions: [
      "Dose-dependent peripheral edema is a common adverse effect, not responsive to diuretics (manage by dose reduction or adding ACEi/ARB).",
      "Use with caution in severe aortic stenosis (may decrease myocardial perfusion).",
      "Titrate carefully in patients with severe hepatic impairment."
    ]
  },
  {
    inn: "Atorvastatin",
    saltVariants: ["atorvastatin", "atorvastatin calcium"],
    therapeuticClass: "HMG-CoA Reductase Inhibitor / Statin",
    primaryIndications: ["Primary & Secondary Prevention of ASCVD", "Hypercholesterolemia", "Acute Coronary Syndrome"],
    standardRoutes: ["Oral"],
    availableStrengths: ["10mg", "20mg", "40mg", "80mg"],
    pakistanDrapBrands: [
      { brandName: "Lipitor", manufacturer: "Pfizer Pakistan / Viatris", dosageForms: ["Film-coated Tablet"], strengths: ["10mg", "20mg", "40mg", "80mg"], isPakistanDrap: true },
      { brandName: "Atocor", manufacturer: "Getz Pharma", dosageForms: ["Film-coated Tablet"], strengths: ["10mg", "20mg", "40mg"], isPakistanDrap: true },
      { brandName: "Lipotec", manufacturer: "Searle", dosageForms: ["Tablet"], strengths: ["10mg", "20mg", "40mg"], isPakistanDrap: true },
      { brandName: "Tarden", manufacturer: "Highnoon", dosageForms: ["Tablet"], strengths: ["10mg", "20mg", "40mg"], isPakistanDrap: true }
    ],
    internationalBrands: [
      { brandName: "Lipitor", manufacturer: "Pfizer / Viatris", dosageForms: ["Tablet"], strengths: ["10mg", "20mg", "40mg", "80mg"], isPakistanDrap: false }
    ],
    clinicalCautions: [
      "In ACS, initiate high-intensity statin therapy (Atorvastatin 80mg or 40mg daily) regardless of baseline LDL.",
      "Instruct patients to report unexplained muscle pain, tenderness, or weakness (rhabdomyolysis warning).",
      "Avoid concurrent high-dose clarithromycin, itraconazole, or gemfibrozil (CYP3A4 interactions)."
    ]
  },
  {
    inn: "Aspirin",
    saltVariants: ["acetylsalicylic acid", "asa", "aspirin"],
    therapeuticClass: "Antiplatelet / COX-1 Inhibitor",
    primaryIndications: ["Acute Coronary Syndrome", "Secondary Prevention of Myocardial Infarction / Ischemic Stroke", "Post-PCI Dual Antiplatelet Therapy"],
    standardRoutes: ["Oral", "Chewable", "Suppository"],
    availableStrengths: ["75mg", "81mg", "100mg", "150mg", "300mg", "325mg"],
    pakistanDrapBrands: [
      { brandName: "Disprin", manufacturer: "Reckitt Benckiser Pakistan", dosageForms: ["Soluble Tablet"], strengths: ["300mg"], isPakistanDrap: true },
      { brandName: "Loprin", manufacturer: "Highnoon Laboratories", dosageForms: ["Enteric Coated Tablet"], strengths: ["75mg", "150mg"], isPakistanDrap: true },
      { brandName: "Ascard", manufacturer: "Atco Laboratories", dosageForms: ["Enteric Coated Tablet"], strengths: ["75mg", "150mg"], isPakistanDrap: true },
      { brandName: "Cardioprin", manufacturer: "ICI Pakistan / Lucky Core", dosageForms: ["Enteric Coated Tablet"], strengths: ["100mg"], isPakistanDrap: true },
      { brandName: "Asapin", manufacturer: "Searle", dosageForms: ["Enteric Coated Tablet"], strengths: ["75mg", "150mg"], isPakistanDrap: true }
    ],
    internationalBrands: [
      { brandName: "Bayer Aspirin", manufacturer: "Bayer", dosageForms: ["Chewable Tablet", "Enteric Coated"], strengths: ["81mg", "325mg"], isPakistanDrap: false },
      { brandName: "Ecotrin", manufacturer: "Meda", dosageForms: ["Enteric Coated Tablet"], strengths: ["81mg", "325mg"], isPakistanDrap: false }
    ],
    clinicalCautions: [
      "In suspected Acute Coronary Syndrome (STEMI/NSTEMI), give immediately non-enteric chewable loading dose of 162mg - 325mg.",
      "High risk of GI ulceration and upper GI hemorrhage; co-prescribe PPI in high-risk patients.",
      "Contraindicated in active peptic ulcer bleeding, severe bleeding diathesis, and in pediatric viral illness (Reye syndrome)."
    ],
    highRiskCategory: "Anticoagulant"
  },

  // CRITICAL ANTIMICROBIALS & SEPSIS
  {
    inn: "Ceftriaxone",
    saltVariants: ["ceftriaxone", "ceftriaxone sodium"],
    therapeuticClass: "Third-Generation Cephalosporin Antibiotic",
    primaryIndications: ["Bacterial Sepsis", "Bacterial Meningitis", "Community-Acquired Pneumonia", "Typhoid Fever", "Complicated UTI"],
    standardRoutes: ["IV", "IM"],
    availableStrengths: ["250mg", "500mg", "1g", "2g"],
    pakistanDrapBrands: [
      { brandName: "Rocephin", manufacturer: "Roche / Martin Dow", dosageForms: ["Vial for IV/IM"], strengths: ["250mg", "500mg", "1g", "2g"], isPakistanDrap: true },
      { brandName: "Cefepime / Oxicef Component", manufacturer: "Getz Pharma", dosageForms: ["Vial"], strengths: ["500mg", "1g"], isPakistanDrap: true },
      { brandName: "Cefspan / Zepor", manufacturer: "Searle", dosageForms: ["Vial"], strengths: ["500mg", "1g", "2g"], isPakistanDrap: true },
      { brandName: "Megacef", manufacturer: "Sami Pharmaceuticals", dosageForms: ["Vial"], strengths: ["500mg", "1g"], isPakistanDrap: true },
      { brandName: "Cefzon / Traxid", manufacturer: "Highnoon", dosageForms: ["Vial"], strengths: ["500mg", "1g"], isPakistanDrap: true }
    ],
    internationalBrands: [
      { brandName: "Rocephin", manufacturer: "Genentech / Roche", dosageForms: ["Vial IV"], strengths: ["1g", "2g"], isPakistanDrap: false }
    ],
    clinicalCautions: [
      "NEVER co-administer with Calcium-containing IV solutions (e.g., Ringer's Lactate / Hartmann's) in the same line due to fatal particulate precipitation.",
      "Dose for bacterial meningitis is 2g IV q12h (double the standard daily dose).",
      "Extensively eliminated via both biliary and renal routes; no dosage reduction needed in isolated renal impairment."
    ]
  },
  {
    inn: "Piperacillin + Tazobactam",
    saltVariants: ["piperacillin tazobactam", "pip tazo", "piperacillin-tazobactam"],
    therapeuticClass: "Antipseudomonal Penicillin + Beta-Lactamase Inhibitor",
    primaryIndications: ["Hospital-Acquired Pneumonia", "Complicated Intra-Abdominal Infection", "Neutropenic Sepsis", "Severe Diabetic Foot Ulcer"],
    standardRoutes: ["IV Infusion"],
    availableStrengths: ["2.25g", "4.5g"],
    pakistanDrapBrands: [
      { brandName: "Tazocin", manufacturer: "Pfizer Pakistan", dosageForms: ["Vial IV"], strengths: ["2.25g", "4.5g"], isPakistanDrap: true },
      { brandName: "Tazobid", manufacturer: "Getz Pharma", dosageForms: ["Vial IV"], strengths: ["2.25g", "4.5g"], isPakistanDrap: true },
      { brandName: "Pipril-T", manufacturer: "Searle", dosageForms: ["Vial IV"], strengths: ["4.5g"], isPakistanDrap: true },
      { brandName: "Maxipim-T Component", manufacturer: "Sami", dosageForms: ["Vial IV"], strengths: ["4.5g"], isPakistanDrap: true }
    ],
    internationalBrands: [
      { brandName: "Zosyn", manufacturer: "Pfizer", dosageForms: ["Vial IV", "Galaxy Bag"], strengths: ["3.375g", "4.5g"], isPakistanDrap: false },
      { brandName: "Tazocin", manufacturer: "Pfizer / Sandoz", dosageForms: ["Vial IV"], strengths: ["4.5g"], isPakistanDrap: false }
    ],
    clinicalCautions: [
      "Extended 4-hour IV infusion improves pharmacokinetic target attainment in critically ill septic patients.",
      "Co-administration with Vancomycin increases the incidence of Acute Kidney Injury (AKI); monitor renal function closely.",
      "Renal dose reduction mandatory if CrCl < 50 mL/min."
    ],
    highRiskCategory: "Renal Dose Adjustment Required"
  },
  {
    inn: "Meropenem",
    saltVariants: ["meropenem", "meropenem trihydrate"],
    therapeuticClass: "Carbapenem Antibiotic",
    primaryIndications: ["Severe Sepsis", "Meningitis", "Complicated Intra-Abdominal Sepsis", "MDR Gram-Negative Infection"],
    standardRoutes: ["IV Bolus", "IV Infusion"],
    availableStrengths: ["500mg", "1g"],
    pakistanDrapBrands: [
      { brandName: "Meronem", manufacturer: "Pfizer / AstraZeneca Pakistan", dosageForms: ["Vial IV"], strengths: ["500mg", "1g"], isPakistanDrap: true },
      { brandName: "Mepen", manufacturer: "Getz Pharma", dosageForms: ["Vial IV"], strengths: ["500mg", "1g"], isPakistanDrap: true },
      { brandName: "Meromax", manufacturer: "Searle", dosageForms: ["Vial IV"], strengths: ["500mg", "1g"], isPakistanDrap: true },
      { brandName: "Penomer", manufacturer: "Highnoon", dosageForms: ["Vial IV"], strengths: ["500mg", "1g"], isPakistanDrap: true }
    ],
    internationalBrands: [
      { brandName: "Merrem", manufacturer: "Pfizer", dosageForms: ["Vial IV"], strengths: ["500mg", "1g"], isPakistanDrap: false }
    ],
    clinicalCautions: [
      "Carbapenem of choice in CNS infections/meningitis due to significantly lower neurotoxicity/seizure risk compared to Imipenem/Cilastatin.",
      "Severely decreases serum Valproate/Divalproex concentrations (up to 80% drop within 24h) leading to breakthrough seizures; co-prescription strongly discouraged.",
      "Renal adjustment mandatory based on CrCl."
    ],
    highRiskCategory: "Renal Dose Adjustment Required"
  },

  // ANALGESICS, RESPIRATORY & EMERGENCY ADJUNCTS
  {
    inn: "Paracetamol",
    saltVariants: ["acetaminophen", "paracetamol", "apap"],
    therapeuticClass: "Analgesic / Antipyretic",
    primaryIndications: ["Mild-to-Moderate Pain", "Fever", "Multimodal Postoperative Analgesia"],
    standardRoutes: ["Oral", "IV Infusion", "Rectal"],
    availableStrengths: ["500mg", "1000mg", "10mg/mL IV", "120mg/5mL", "250mg/5mL"],
    pakistanDrapBrands: [
      { brandName: "Panadol", manufacturer: "GSK Consumer Healthcare Pakistan", dosageForms: ["Tablet 500mg", "Extra", "Extend 665mg", "Suspension"], strengths: ["500mg", "665mg"], isPakistanDrap: true },
      { brandName: "Calpol", manufacturer: "GSK Pakistan", dosageForms: ["Suspension", "Tablet"], strengths: ["120mg/5mL", "250mg/5mL", "500mg"], isPakistanDrap: true },
      { brandName: "Disprol", manufacturer: "Reckitt Benckiser", dosageForms: ["Tablet", "Suspension"], strengths: ["500mg"], isPakistanDrap: true },
      { brandName: "Febrol", manufacturer: "Getz Pharma", dosageForms: ["Tablet", "IV Infusion 100mL", "Suspension"], strengths: ["500mg", "1000mg/100mL"], isPakistanDrap: true },
      { brandName: "Perfalgan Component", manufacturer: "Bristol Myers Squibb / Searle", dosageForms: ["IV Infusion 100mL"], strengths: ["1000mg/100mL"], isPakistanDrap: true }
    ],
    internationalBrands: [
      { brandName: "Tylenol", manufacturer: "Kenvue / Johnson & Johnson", dosageForms: ["Tablet", "Caplet", "Liquid"], strengths: ["325mg", "500mg", "650mg"], isPakistanDrap: false },
      { brandName: "Ofirmev", manufacturer: "Mallinckrodt", dosageForms: ["IV Vial 100mL"], strengths: ["1000mg/100mL"], isPakistanDrap: false },
      { brandName: "Panadol", manufacturer: "Haleon", dosageForms: ["Tablet"], strengths: ["500mg"], isPakistanDrap: false }
    ],
    clinicalCautions: [
      "Maximum recommended adult dose is 4,000 mg (4g) in 24 hours (lower to 2,000 - 3,000 mg in chronic liver disease or chronic alcohol use).",
      "Check total daily dose from combination medications (e.g., Panadol Extra contains Caffeine, co-codamol contains Codeine).",
      "Acute overdose antidote is N-Acetylcysteine (NAC) based on Rumack-Matthew nomogram."
    ]
  },
  {
    inn: "Salbutamol",
    saltVariants: ["albuterol", "salbutamol", "salbutamol sulfate", "albuterol sulfate"],
    therapeuticClass: "Short-Acting Beta-2 Agonist (SABA) Bronchodilator",
    primaryIndications: ["Acute Bronchospasm (Asthma Exacerbation)", "COPD Exacerbation", "Acute Hyperkalemia (Adjunctive Shift Agent)"],
    standardRoutes: ["Inhalation MDI", "Nebulizer Solution", "Oral Syrup"],
    availableStrengths: ["100mcg/puff", "2.5mg/2.5mL Nebules", "5mg/2.5mL Nebules"],
    pakistanDrapBrands: [
      { brandName: "Ventolin", manufacturer: "GSK Pakistan", dosageForms: ["Evohaler MDI", "Nebules", "Expectorant", "Rotacaps"], strengths: ["100mcg/dose", "2.5mg/2.5mL", "5mg/2.5mL"], isPakistanDrap: true },
      { brandName: "Asthalin", manufacturer: "Cipla / Searle", dosageForms: ["Inhaler", "Nebules"], strengths: ["100mcg", "2.5mg"], isPakistanDrap: true },
      { brandName: "Salbo", manufacturer: "Getz Pharma", dosageForms: ["Inhaler", "Respirator Solution"], strengths: ["100mcg", "2.5mg"], isPakistanDrap: true }
    ],
    internationalBrands: [
      { brandName: "Ventolin HFA", manufacturer: "GSK", dosageForms: ["MDI"], strengths: ["90mcg/puff"], isPakistanDrap: false },
      { brandName: "ProAir HFA", manufacturer: "Teva", dosageForms: ["MDI"], strengths: ["90mcg/puff"], isPakistanDrap: false }
    ],
    clinicalCautions: [
      "Causes intracellular potassium shifting: In high doses (10-20mg nebulized), used as temporizing therapy for life-threatening hyperkalemia.",
      "Common side effects include tachycardia, tremors, and mild transient lactic acidosis.",
      "In acute severe asthma, administer via nebulizer with continuous oxygen."
    ]
  }
];

/**
 * Normalizes query string for robust salt and dosage matching
 */
function normalizeQuery(input: string): { cleanText: string; detectedStrength?: string } {
  let text = input.toLowerCase().trim();
  
  // Extract strength if present (e.g. 500mg, 10mg, 2.5g, 100iu)
  const strengthMatch = text.match(/\b\d+(\.\d+)?\s*(mg|mcg|g|iu|iu\/ml|ml)\b/i);
  const detectedStrength = strengthMatch ? strengthMatch[0].replace(/\s+/g, '') : undefined;

  // Clean common noise words and punctuation
  text = text
    .replace(/[,\/\\\-\+]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return { cleanText: text, detectedStrength };
}

/**
 * Deterministic rule-based generic-to-brand matcher
 */
export function matchGenericToBrands(rawInput: string): PharmaMatchResult {
  if (!rawInput || typeof rawInput !== 'string' || !rawInput.trim()) {
    return {
      query: rawInput || '',
      matched: false,
      pakistanBrands: [],
      internationalBrands: [],
      clinicalCautions: []
    };
  }

  const { cleanText, detectedStrength } = normalizeQuery(rawInput);

  for (const record of PHARMA_FORMULARY) {
    const innClean = record.inn.toLowerCase();
    
    // Check exact INN match or partial containment
    let isMatch = cleanText.includes(innClean) || innClean.includes(cleanText);

    // Check salt variants
    let matchedSalt: string | undefined;
    if (!isMatch) {
      for (const salt of record.saltVariants) {
        if (cleanText.includes(salt.toLowerCase()) || salt.toLowerCase().includes(cleanText)) {
          isMatch = true;
          matchedSalt = salt;
          break;
        }
      }
    }

    // Check brand name reverse match
    if (!isMatch) {
      const allBrands = [...record.pakistanDrapBrands, ...record.internationalBrands];
      for (const b of allBrands) {
        if (cleanText.includes(b.brandName.toLowerCase())) {
          isMatch = true;
          break;
        }
      }
    }

    if (isMatch) {
      // Filter brands by strength if strength was parsed
      let pakBrands = record.pakistanDrapBrands;
      let intlBrands = record.internationalBrands;

      if (detectedStrength) {
        const normStrength = detectedStrength.toLowerCase();
        const filteredPak = pakBrands.filter(b => b.strengths.some(s => s.toLowerCase().includes(normStrength)));
        const filteredIntl = intlBrands.filter(b => b.strengths.some(s => s.toLowerCase().includes(normStrength)));
        if (filteredPak.length > 0) pakBrands = filteredPak;
        if (filteredIntl.length > 0) intlBrands = filteredIntl;
      }

      return {
        query: rawInput,
        matched: true,
        genericInn: record.inn,
        saltMatched: matchedSalt || record.inn,
        therapeuticClass: record.therapeuticClass,
        matchedStrength: detectedStrength,
        pakistanBrands: pakBrands,
        internationalBrands: intlBrands,
        clinicalCautions: record.clinicalCautions,
        highRiskCategory: record.highRiskCategory
      };
    }
  }

  return {
    query: rawInput,
    matched: false,
    pakistanBrands: [],
    internationalBrands: [],
    clinicalCautions: [
      "No exact Pakistan DRAP or international generic match found in local high-yield formulary.",
      "Verify spelling against British National Formulary (BNF) or DRAP active pharmaceutical ingredient index."
    ]
  };
}

/**
 * Scans clinical recommendation text and enriches identified generics with Pakistan DRAP brands
 */
export function enrichPlanWithPharmaBrands(planText: string): { enrichedText: string; matchedDrugs: PharmaMatchResult[] } {
  if (!planText || typeof planText !== 'string') {
    return { enrichedText: planText || '', matchedDrugs: [] };
  }

  const matchedDrugs: PharmaMatchResult[] = [];
  const seenInns = new Set<string>();

  for (const record of PHARMA_FORMULARY) {
    const regex = new RegExp(`\\b(${record.inn}|${record.saltVariants.join('|')})\\b`, 'i');
    if (regex.test(planText)) {
      if (!seenInns.has(record.inn)) {
        seenInns.add(record.inn);
        const match = matchGenericToBrands(record.inn);
        if (match.matched) {
          matchedDrugs.push(match);
        }
      }
    }
  }

  let enrichedText = planText;
  if (matchedDrugs.length > 0) {
    const pharmaSection = [
      "\n\n### Formularies & Pakistan DRAP Brand Equivalents:",
      ...matchedDrugs.map(d => {
        const topDrap = d.pakistanBrands.slice(0, 3).map(b => `${b.brandName} (${b.manufacturer})`).join(', ');
        const topIntl = d.internationalBrands.slice(0, 2).map(b => b.brandName).join(', ');
        return `- **${d.genericInn}** (${d.therapeuticClass}):\n  - *Pakistan DRAP Brands:* ${topDrap || 'Available locally via general generic'}\n  - *International Reference:* ${topIntl || 'Standard INN'}`;
      })
    ].join('\n');
    enrichedText += pharmaSection;
  }

  return { enrichedText, matchedDrugs };
}
