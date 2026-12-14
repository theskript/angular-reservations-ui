export interface ValidationProblems {
  email?: string;
  others: string[];
}

const EMAIL_FIELD = /^(body\.)?customer_ref\b/;

export function mapValidation(detail: string): ValidationProblems {
  const problems: ValidationProblems = { others: [] };
  for (const part of detail.split('; ')) {
    const text = part.trim();
    if (!text) {
      continue;
    }
    if (EMAIL_FIELD.test(text)) {
      problems.email ??= text;
    } else {
      problems.others.push(text);
    }
  }
  return problems;
}
