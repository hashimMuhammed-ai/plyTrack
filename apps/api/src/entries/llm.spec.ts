import {
  BadGatewayException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  DEFAULT_CATEGORIES,
  TransactionType,
} from '@plywood/shared-types';
import { LLM_FETCH, LlmCategoryOption, LlmService } from './llm.service';

const TEST_CATEGORIES: LlmCategoryOption[] = DEFAULT_CATEGORIES.map(
  (name, idx) => ({
    id: `cat-${idx + 1}`,
    name,
  })
);

function makeJsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn().mockResolvedValue(body),
  } as unknown as Response;
}

function makeGeminiSuccess(modelJson: unknown): Response {
  return makeJsonResponse({
    candidates: [
      {
        content: {
          parts: [
            {
              text:
                typeof modelJson === 'string'
                  ? modelJson
                  : JSON.stringify(modelJson),
            },
          ],
        },
      },
    ],
  });
}

describe('LlmService', () => {
  const originalApiKey = process.env['GEMINI_API_KEY'];
  const originalModel = process.env['GEMINI_MODEL'];
  let fetchMock: jest.Mock;
  let service: LlmService;

  beforeEach(async () => {
    process.env['GEMINI_API_KEY'] = 'test-gemini-key';
    delete process.env['GEMINI_MODEL'];

    fetchMock = jest.fn();

    const moduleRef = await Test.createTestingModule({
      providers: [
        LlmService,
        { provide: LLM_FETCH, useValue: fetchMock },
      ],
    }).compile();

    service = moduleRef.get(LlmService);
  });

  afterAll(() => {
    if (originalApiKey === undefined) {
      delete process.env['GEMINI_API_KEY'];
    } else {
      process.env['GEMINI_API_KEY'] = originalApiKey;
    }
    if (originalModel === undefined) {
      delete process.env['GEMINI_MODEL'];
    } else {
      process.env['GEMINI_MODEL'] = originalModel;
    }
  });

  it('calls Gemini with temperature 0, fixed categories, and strict JSON schema and returns validated EXPENSE draft', async () => {
    fetchMock.mockResolvedValueOnce(
      makeGeminiSuccess({
        type: 'EXPENSE',
        amount: 100000,
        amountPaid: 100000,
        categoryName: 'Wood',
        itemName: 'wood',
        quantity: null,
        unit: null,
        customerName: null,
        supplierName: null,
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      })
    );

    const draft = await service.parseEntry(
      '  wood buyed 100000  ',
      TEST_CATEGORIES,
      '2026-11-26'
    );

    expect(draft).toEqual({
      type: TransactionType.EXPENSE,
      amount: 100000,
      amountPaid: 100000,
      categoryId: 'cat-1',
      itemName: 'wood',
      date: '2026-11-26',
      rawText: 'wood buyed 100000',
      needsClarification: false,
      clarificationQuestions: [],
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('gemini-2.5-flash:generateContent');
    expect(init.headers['x-goog-api-key']).toBe('test-gemini-key');

    const sentBody = JSON.parse(init.body as string);
    expect(sentBody.generationConfig.temperature).toBe(0);
    expect(sentBody.generationConfig.responseMimeType).toBe('application/json');
    expect(
      sentBody.generationConfig.responseSchema.properties.categoryName.enum
    ).toEqual([...DEFAULT_CATEGORIES]);
  });

  it('parses a SALE draft and strips categoryId even if model includes categoryName', async () => {
    fetchMock.mockResolvedValueOnce(
      makeGeminiSuccess({
        type: 'SALE',
        amount: 45000,
        amountPaid: 20000,
        categoryName: 'Wood',
        itemName: 'plywood',
        quantity: 20,
        unit: 'sheets',
        customerName: 'Ravi',
        supplierName: null,
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      })
    );

    const draft = await service.parseEntry(
      'sold 20 sheets to Ravi 45000 paid 20000',
      TEST_CATEGORIES,
      '2026-11-26'
    );

    expect(draft.type).toBe(TransactionType.SALE);
    expect(draft.categoryId).toBeUndefined();
    expect(draft.customerName).toBe('Ravi');
    expect(draft.quantity).toBe(20);
    expect(draft.unit).toBe('sheets');
    expect(draft.amount).toBe(45000);
    expect(draft.amountPaid).toBe(20000);
  });

  it('rejects empty text or empty categories with BadRequestException', async () => {
    await expect(
      service.parseEntry('   ', TEST_CATEGORIES)
    ).rejects.toThrow(BadRequestException);

    await expect(service.parseEntry('wood 5000', [])).rejects.toThrow(
      BadRequestException
    );
  });

  it('throws ServiceUnavailableException when GEMINI_API_KEY is missing', async () => {
    delete process.env['GEMINI_API_KEY'];

    await expect(
      service.parseEntry('wood 5000', TEST_CATEGORIES)
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('throws BadGatewayException on network errors', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'));

    await expect(
      service.parseEntry('wood 5000', TEST_CATEGORIES)
    ).rejects.toThrow(BadGatewayException);
  });

  it('throws BadGatewayException when Gemini returns a non-OK status', async () => {
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse({ error: { message: 'Quota exceeded' } }, 429)
    );

    await expect(
      service.parseEntry('wood 5000', TEST_CATEGORIES)
    ).rejects.toThrow(/Quota exceeded/);
  });

  it('throws BadGatewayException when Gemini returns empty candidates', async () => {
    fetchMock.mockResolvedValueOnce(makeJsonResponse({ candidates: [] }));

    await expect(
      service.parseEntry('wood 5000', TEST_CATEGORIES)
    ).rejects.toThrow(BadGatewayException);
  });

  it('never returns a malformed JSON response as a valid draft', async () => {
    fetchMock.mockResolvedValueOnce(makeGeminiSuccess('{invalid json'));

    await expect(
      service.parseEntry('wood 5000', TEST_CATEGORIES)
    ).rejects.toThrow(BadGatewayException);
  });

  it('never returns a non-object JSON response as a valid draft', async () => {
    fetchMock.mockResolvedValueOnce(makeGeminiSuccess(['not', 'an', 'object']));

    await expect(
      service.parseEntry('wood 5000', TEST_CATEGORIES)
    ).rejects.toThrow(BadGatewayException);
  });

  it('rejects EXPENSE drafts with unknown or missing categoryName', async () => {
    fetchMock.mockResolvedValueOnce(
      makeGeminiSuccess({
        type: 'EXPENSE',
        amount: 5000,
        amountPaid: 5000,
        categoryName: 'InventedCategory',
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      })
    );

    await expect(
      service.parseEntry('wood 5000', TEST_CATEGORIES)
    ).rejects.toThrow(/unknown category/i);

    fetchMock.mockResolvedValueOnce(
      makeGeminiSuccess({
        type: 'EXPENSE',
        amount: 5000,
        amountPaid: 5000,
        categoryName: null,
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      })
    );

    await expect(
      service.parseEntry('wood 5000', TEST_CATEGORIES)
    ).rejects.toThrow(BadGatewayException);
  });

  it('rejects model responses that fail ParsedEntrySchema zod validation', async () => {
    fetchMock.mockResolvedValueOnce(
      makeGeminiSuccess({
        type: 'SALE',
        amount: -100,
        amountPaid: 0,
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      })
    );

    await expect(
      service.parseEntry('sold wood', TEST_CATEGORIES)
    ).rejects.toThrow(/invalid draft/i);

    fetchMock.mockResolvedValueOnce(
      makeGeminiSuccess({
        type: 'UNKNOWN_TYPE',
        amount: 100,
        amountPaid: 100,
        date: '2026-11-26',
        needsClarification: false,
        clarificationQuestions: [],
      })
    );

    await expect(
      service.parseEntry('something 100', TEST_CATEGORIES)
    ).rejects.toThrow(BadGatewayException);
  });
});
