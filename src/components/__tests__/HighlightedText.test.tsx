import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { HighlightedText, findSearchMatches } from '../HighlightedText';
import type { DetectedEntity } from '../../types/privacy';

describe('HighlightedText Component', () => {
  it('renders detected PII spans and updates inspector details when clicked', () => {
    const text = 'Reach out to dev@acme.io or ABCPK4829M';
    const entities: DetectedEntity[] = [
      {
        id: 'ent_1',
        ruleId: 'rule_email',
        ruleName: 'Email Address',
        category: 'email',
        start: 13,
        end: 24,
        value: 'dev@acme.io',
        confidence: 'validated',
        validationDetail: 'RFC-compliant email syntax',
        replacement: '[EMAIL_REDACTED]',
      },
      {
        id: 'ent_2',
        ruleId: 'rule_pan',
        ruleName: 'Indian PAN Number',
        category: 'pan',
        start: 28,
        end: 38,
        value: 'ABCPK4829M',
        confidence: 'validated',
        validationDetail: 'PAN format valid · Entity: Individual',
        replacement: '[PAN_REDACTED]',
      },
    ];

    render(<HighlightedText text={text} entities={entities} activeCategoryFilter="all" />);

    expect(screen.getByText('dev@acme.io')).toBeInTheDocument();
    expect(screen.getByText('[EMAIL_REDACTED]')).toBeInTheDocument();

    fireEvent.click(screen.getByText('ABCPK4829M'));
    expect(screen.getByText('[PAN_REDACTED]')).toBeInTheDocument();
    expect(screen.getByText('PAN format valid · Entity: Individual')).toBeInTheDocument();
  });

  it('layers search highlights inside both plain text and PII entity spans', () => {
    const text = 'Contact dev@acme.io regarding acme billing';
    const entities: DetectedEntity[] = [
      {
        id: 'ent_1',
        ruleId: 'rule_email',
        ruleName: 'Email Address',
        category: 'email',
        start: 8,
        end: 19,
        value: 'dev@acme.io',
        confidence: 'validated',
        validationDetail: 'RFC-compliant email syntax',
        replacement: '[EMAIL_REDACTED]',
      },
    ];

    const matches = findSearchMatches(text, 'acme', false);
    expect(matches).toHaveLength(2);

    render(
      <HighlightedText
        text={text}
        entities={entities}
        activeCategoryFilter="all"
        searchQuery="acme"
        activeMatchIndex={0}
      />
    );

    const marks = screen.getAllByText('acme');
    expect(marks).toHaveLength(2);
    expect(marks[0].tagName).toBe('MARK');
    expect(marks[1].tagName).toBe('MARK');
  });
});
