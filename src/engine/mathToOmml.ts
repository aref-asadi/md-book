import {
  Math as DocxMath,
  MathFraction,
  MathRadical,
  MathRun,
  MathSubScript,
  MathSuperScript,
  type MathComponent,
} from 'docx';

const LATEX_SYMBOLS: Record<string, string> = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ε',
  varepsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  pi: 'π',
  rho: 'ρ',
  sigma: 'σ',
  tau: 'τ',
  upsilon: 'υ',
  phi: 'φ',
  varphi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Xi: 'Ξ',
  Pi: 'Π',
  Sigma: 'Σ',
  Phi: 'Φ',
  Psi: 'Ψ',
  Omega: 'Ω',
  infty: '∞',
  pm: '±',
  mp: '∓',
  times: '×',
  div: '÷',
  cdot: '·',
  leq: '≤',
  le: '≤',
  geq: '≥',
  ge: '≥',
  neq: '≠',
  ne: '≠',
  approx: '≈',
  equiv: '≡',
  sim: '∼',
  propto: '∝',
  partial: '∂',
  nabla: '∇',
  sum: '∑',
  prod: '∏',
  int: '∫',
  iint: '∬',
  oint: '∮',
  forall: '∀',
  exists: '∃',
  in: '∈',
  notin: '∉',
  subset: '⊂',
  subseteq: '⊆',
  cup: '∪',
  cap: '∩',
  rightarrow: '→',
  to: '→',
  leftarrow: '←',
  Rightarrow: '⇒',
  Leftarrow: '⇐',
  leftrightarrow: '↔',
  Leftrightarrow: '⇔',
  ldots: '…',
  cdots: '⋯',
  degree: '°',
};

function readBraceGroup(input: string, startIndex: number): { content: string; nextIndex: number } {
  if (input[startIndex] !== '{') {
    return { content: input[startIndex] || '', nextIndex: startIndex + 1 };
  }
  let depth = 0;
  let i = startIndex;
  while (i < input.length) {
    if (input[i] === '{') depth++;
    else if (input[i] === '}') {
      depth--;
      if (depth === 0) {
        return { content: input.slice(startIndex + 1, i), nextIndex: i + 1 };
      }
    }
    i++;
  }
  return { content: input.slice(startIndex + 1), nextIndex: input.length };
}

function readBracketGroup(input: string, startIndex: number): { content: string; nextIndex: number } | null {
  if (input[startIndex] !== '[') return null;
  let depth = 0;
  let i = startIndex;
  while (i < input.length) {
    if (input[i] === '[') depth++;
    else if (input[i] === ']') {
      depth--;
      if (depth === 0) {
        return { content: input.slice(startIndex + 1, i), nextIndex: i + 1 };
      }
    }
    i++;
  }
  return null;
}

function skipSpaces(input: string, idx: number): number {
  let i = idx;
  while (i < input.length && /\s/.test(input[i])) i++;
  return i;
}

function parseLatexToComponents(expr: string): MathComponent[] {
  const components: MathComponent[] = [];
  let buffer = '';

  const flushBuffer = () => {
    if (buffer.length > 0) {
      components.push(new MathRun(buffer));
      buffer = '';
    }
  };

  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];

    // LaTeX command
    if (ch === '\\') {
      let j = i + 1;
      if (j < expr.length && !/[a-zA-Z]/.test(expr[j])) {
        // Escaped punctuation like \{, \}, \, \;
        const esc = expr[j];
        if (esc === ',' || esc === ';' || esc === ':' || esc === ' ') {
          buffer += ' ';
        } else {
          buffer += esc;
        }
        i = j + 1;
        continue;
      }

      while (j < expr.length && /[a-zA-Z]/.test(expr[j])) j++;
      const cmd = expr.slice(i + 1, j);
      i = j;

      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        flushBuffer();
        i = skipSpaces(expr, i);
        const num = readBraceGroup(expr, i);
        i = skipSpaces(expr, num.nextIndex);
        const den = readBraceGroup(expr, i);
        i = den.nextIndex;
        components.push(
          new MathFraction({
            numerator: parseLatexToComponents(num.content),
            denominator: parseLatexToComponents(den.content),
          })
        );
        continue;
      }

      if (cmd === 'sqrt') {
        flushBuffer();
        i = skipSpaces(expr, i);
        const deg = readBracketGroup(expr, i);
        if (deg) {
          i = skipSpaces(expr, deg.nextIndex);
        }
        const rad = readBraceGroup(expr, i);
        i = rad.nextIndex;
        components.push(
          new MathRadical({
            children: parseLatexToComponents(rad.content),
            degree: deg ? parseLatexToComponents(deg.content) : undefined,
          })
        );
        continue;
      }

      if (cmd === 'text' || cmd === 'mathrm' || cmd === 'mathbf' || cmd === 'mathit') {
        i = skipSpaces(expr, i);
        const grp = readBraceGroup(expr, i);
        i = grp.nextIndex;
        buffer += grp.content;
        continue;
      }

      if (cmd === 'left' || cmd === 'right') {
        continue;
      }

      if (LATEX_SYMBOLS[cmd]) {
        buffer += LATEX_SYMBOLS[cmd];
      } else {
        buffer += cmd;
      }
      continue;
    }

    // Superscript ^ or Subscript _
    if (ch === '^' || ch === '_') {
      let baseComponents: MathComponent[];
      if (buffer.length > 0) {
        const lastChar = buffer.slice(-1);
        buffer = buffer.slice(0, -1);
        flushBuffer();
        baseComponents = [new MathRun(lastChar)];
      } else if (components.length > 0) {
        baseComponents = [components.pop()!];
      } else {
        baseComponents = [new MathRun(' ')];
      }

      i = skipSpaces(expr, i + 1);
      const grp = readBraceGroup(expr, i);
      i = grp.nextIndex;
      const scriptComponents = parseLatexToComponents(grp.content);

      if (ch === '^') {
        components.push(
          new MathSuperScript({
            children: baseComponents,
            superScript: scriptComponents,
          })
        );
      } else {
        components.push(
          new MathSubScript({
            children: baseComponents,
            subScript: scriptComponents,
          })
        );
      }
      continue;
    }

    // Plain brace group
    if (ch === '{') {
      flushBuffer();
      const grp = readBraceGroup(expr, i);
      i = grp.nextIndex;
      components.push(...parseLatexToComponents(grp.content));
      continue;
    }

    buffer += ch;
    i++;
  }

  flushBuffer();
  return components.length > 0 ? components : [new MathRun(expr)];
}

/**
 * Converts a LaTeX math expression into a native Word OpenXML `<m:oMath>` object
 * so formulas are editable inside Microsoft Word & LibreOffice Writer.
 */
export function latexToDocxMath(latex: string): DocxMath {
  return new DocxMath({
    children: parseLatexToComponents(latex.trim()),
  });
}
