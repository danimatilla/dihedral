// @vitest-environment jsdom

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';

describe('App', () => {
  it('renders the shell heading and separator', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Dihedral' })).toBeInTheDocument();
    expect(screen.getByRole('separator')).toBeInTheDocument();
  });
});
