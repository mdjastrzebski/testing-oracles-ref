import type { ButtonHTMLAttributes } from 'react';

export function Button({ variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' }) {
  return <button type="button" className={`button ${variant} ${className}`} {...props} />;
}

export function Stepper({ testId, value, max, onChange, decreaseLabel, increaseLabel }: { testId: string; value: number; max: number; onChange: (value: number) => void; decreaseLabel: string; increaseLabel: string }) {
  return (
    <div className="stepper" data-testid={testId}>
      <button type="button" className="step decrease" data-testid={`${testId}-decrease`} aria-label={decreaseLabel} disabled={value <= 1} onClick={() => onChange(value - 1)}>
        −
      </button>
      <span className="quantity" data-testid={`${testId}-value`}>{value}</span>
      <button type="button" className="step" data-testid={`${testId}-increase`} aria-label={increaseLabel} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </div>
  );
}
