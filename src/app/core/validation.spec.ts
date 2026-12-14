import { mapValidation } from './validation';

describe('mapValidation', () => {
  it('maps a customer_ref problem from the framework message to the email field', () => {
    const result = mapValidation('body.customer_ref: String should have at least 1 character');

    expect(result.email).toBe('body.customer_ref: String should have at least 1 character');
    expect(result.others).toEqual([]);
  });

  it('maps a customer_ref problem from the service message to the email field', () => {
    expect(mapValidation('customer_ref is not valid').email).toBe('customer_ref is not valid');
  });

  it('keeps other problems as form-level messages', () => {
    const result = mapValidation('slot_start must be on the hour');

    expect(result.email).toBeUndefined();
    expect(result.others).toEqual(['slot_start must be on the hour']);
  });

  it('splits several problems and sorts each to its place', () => {
    const result = mapValidation('body.customer_ref: too long; body.slot_start: not a date-time');

    expect(result.email).toBe('body.customer_ref: too long');
    expect(result.others).toEqual(['body.slot_start: not a date-time']);
  });

  it('returns no problems for an empty detail', () => {
    expect(mapValidation('')).toEqual({ others: [] });
  });
});
