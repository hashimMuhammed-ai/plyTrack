import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ParsedEntry,
  ParsedEntrySchema,
  TransactionType,
} from '@plywood/shared-types';
import {
  getTodayKolkataIso,
  normalizeDateKolkata,
} from './normalization.util';

export const LLM_FETCH = 'LLM_FETCH';
export type FetchFn = typeof fetch;

export interface LlmCategoryOption {
  id: string;
  name: string;
}

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_API_BASE =
  'https://generativelanguage.googleapis.com/v1beta/models';
const REQUEST_TIMEOUT_MS = 15_000;

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
    finishReason?: string;
  }>;
  error?: {
    message?: string;
  };
}

/** Normalizes an optional string from model output, dropping blank values. */
function normalizeOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Builds the strict Gemini OpenAPI responseSchema using the fixed category list. */
function buildResponseSchema(categoryNames: string[]) {
  return {
    type: 'OBJECT',
    properties: {
      type: {
        type: 'STRING',
        enum: Object.values(TransactionType),
      },
      amount: {
        type: 'NUMBER',
      },
      amountPaid: {
        type: 'NUMBER',
      },
      categoryName: {
        type: 'STRING',
        enum: categoryNames,
        nullable: true,
      },
      itemName: {
        type: 'STRING',
        nullable: true,
      },
      quantity: {
        type: 'NUMBER',
        nullable: true,
      },
      unit: {
        type: 'STRING',
        nullable: true,
      },
      customerName: {
        type: 'STRING',
        nullable: true,
      },
      supplierName: {
        type: 'STRING',
        nullable: true,
      },
      date: {
        type: 'STRING',
      },
      needsClarification: {
        type: 'BOOLEAN',
      },
      clarificationQuestions: {
        type: 'ARRAY',
        items: { type: 'STRING' },
      },
    },
    required: [
      'type',
      'amount',
      'amountPaid',
      'date',
      'needsClarification',
      'clarificationQuestions',
    ],
  };
}

/** Builds the system prompt instructing Gemini on plywood tracker extraction rules. */
function buildSystemInstruction(
  categoryNames: string[],
  referenceDate: string
): string {
  return [
    'You are a structured data extractor for an Indian plywood company expense, sales, and payment tracker.',
    'Extract fields from the user sentence into the JSON schema. Never perform arithmetic or compute balances.',
    `Today's date in Asia/Kolkata is ${referenceDate}. Default date to "${referenceDate}" in YYYY-MM-DD format unless another date is mentioned.`,
    `Fixed expense categories: ${categoryNames.join(', ')}.`,
    'Rules:',
    '- type must be one of EXPENSE, SALE, PAYMENT_RECEIVED, PAYMENT_MADE.',
    '- For EXPENSE, categoryName MUST be one of the fixed expense categories. If nothing fits, choose "Other" and set needsClarification=true with a question.',
    '- For SALE, PAYMENT_RECEIVED, and PAYMENT_MADE, set categoryName to null.',
    '- Convert Indian shorthand numbers to numeric rupees (e.g. "1 lakh" or "1L" -> 100000, "50k" -> 50000, "1,00,000" -> 100000).',
    '- If no payment info is given for EXPENSE or SALE, default to fully paid (amountPaid = amount).',
    '- For PAYMENT_RECEIVED and PAYMENT_MADE, amountPaid must equal amount.',
    '- If words like credit, pending, due, balance, or later appear without a paid amount, set amountPaid = 0 when total amount is given; if total amount is missing, set amount = 0, amountPaid = 0, needsClarification = true, and ask for the amount.',
    '- If the sentence is ambiguous or missing an amount, set needsClarification = true and include specific clarificationQuestions.',
  ].join('\n');
}

@Injectable()
export class LlmService {
  private readonly fetchImpl: FetchFn;

  constructor(
    @Optional()
    @Inject(LLM_FETCH)
    fetchImpl?: FetchFn
  ) {
    this.fetchImpl = fetchImpl ?? globalThis.fetch;
  }

  /**
   * Calls Gemini with temperature 0, the fixed category list, and a strict JSON schema,
   * then validates the mapped draft against ParsedEntrySchema.
   */
  async parseEntry(
    rawText: string,
    categories: LlmCategoryOption[],
    referenceDate?: string
  ): Promise<ParsedEntry> {
    const trimmedText = rawText.trim();
    if (!trimmedText) {
      throw new BadRequestException('Entry text is required');
    }

    if (categories.length === 0) {
      throw new BadRequestException(
        'At least one active category is required for parsing'
      );
    }

    const apiKey = process.env['GEMINI_API_KEY']?.trim();
    if (!apiKey || apiKey === 'your-gemini-api-key') {
      throw new ServiceUnavailableException(
        'GEMINI_API_KEY is not configured'
      );
    }

    const model =
      process.env['GEMINI_MODEL']?.trim() || DEFAULT_GEMINI_MODEL;
    const todayIso = referenceDate ?? getTodayKolkataIso();
    const categoryNames = categories.map((c) => c.name);

    const requestBody = {
      systemInstruction: {
        parts: [{ text: buildSystemInstruction(categoryNames, todayIso) }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: trimmedText }],
        },
      ],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: buildResponseSchema(categoryNames),
      },
    };

    let response: Response;
    try {
      response = await this.fetchImpl(
        `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify(requestBody),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Unknown network error';
      throw new BadGatewayException(`Failed to reach Gemini API: ${message}`);
    }

    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      try {
        const errPayload =
          (await response.json()) as GeminiGenerateContentResponse;
        if (errPayload?.error?.message) {
          detail = `${detail}: ${errPayload.error.message}`;
        }
      } catch {
        // Ignore non-JSON error body
      }
      throw new BadGatewayException(`Gemini API request failed (${detail})`);
    }

    let apiPayload: GeminiGenerateContentResponse;
    try {
      apiPayload = (await response.json()) as GeminiGenerateContentResponse;
    } catch {
      throw new BadGatewayException('Gemini API returned invalid JSON envelope');
    }

    const rawJsonText =
      apiPayload?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text ?? '')
        .join('')
        .trim() ?? '';

    if (!rawJsonText) {
      throw new BadGatewayException('Gemini API returned an empty response');
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawJsonText);
    } catch {
      throw new BadGatewayException(
        'Gemini returned malformed JSON that could not be parsed'
      );
    }

    if (
      typeof parsedJson !== 'object' ||
      parsedJson === null ||
      Array.isArray(parsedJson)
    ) {
      throw new BadGatewayException(
        'Gemini returned a non-object JSON response'
      );
    }

    const modelOutput = parsedJson as Record<string, unknown>;

    let categoryId: string | undefined;
    if (modelOutput['type'] === TransactionType.EXPENSE) {
      const categoryName = normalizeOptionalString(modelOutput['categoryName']);
      if (!categoryName) {
        throw new BadGatewayException(
          'Gemini returned an EXPENSE draft without a categoryName'
        );
      }
      const matchedCategory =
        categories.find((c) => c.name === categoryName) ??
        categories.find(
          (c) => c.name.toLowerCase() === categoryName.toLowerCase()
        );
      if (!matchedCategory) {
        throw new BadGatewayException(
          `Gemini returned an unknown category "${categoryName}"`
        );
      }
      categoryId = matchedCategory.id;
    }

    const itemName = normalizeOptionalString(modelOutput['itemName']);
    const unit = normalizeOptionalString(modelOutput['unit']);
    const customerName = normalizeOptionalString(modelOutput['customerName']);
    const supplierName = normalizeOptionalString(modelOutput['supplierName']);
    const rawDate = normalizeOptionalString(modelOutput['date']);
    const date = rawDate ? normalizeDateKolkata(rawDate) : null;

    if (!date) {
      throw new BadGatewayException(
        'Gemini returned a draft with an invalid or empty date'
      );
    }

    const candidate = {
      type: modelOutput['type'],
      amount: modelOutput['amount'],
      amountPaid: modelOutput['amountPaid'],
      ...(categoryId !== undefined ? { categoryId } : {}),
      ...(itemName !== undefined ? { itemName } : {}),
      ...(modelOutput['quantity'] !== null &&
      modelOutput['quantity'] !== undefined
        ? { quantity: modelOutput['quantity'] }
        : {}),
      ...(unit !== undefined ? { unit } : {}),
      ...(customerName !== undefined ? { customerName } : {}),
      ...(supplierName !== undefined ? { supplierName } : {}),
      date,
      rawText: trimmedText,
      needsClarification: modelOutput['needsClarification'],
      clarificationQuestions: modelOutput['clarificationQuestions'],
    };

    const validated = ParsedEntrySchema.safeParse(candidate);
    if (!validated.success) {
      const firstIssue = validated.error.issues[0];
      const issuePath = firstIssue?.path.join('.') || 'root';
      const issueMessage = firstIssue?.message || 'Schema validation failed';
      throw new BadGatewayException(
        `Gemini returned an invalid draft (${issuePath}: ${issueMessage})`
      );
    }

    return validated.data;
  }
}
