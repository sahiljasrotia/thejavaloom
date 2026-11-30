export type Level = 'Core' | 'Advanced' | 'Expert';

export interface QA {
  q: string;
  /** Markdown answer */
  a: string;
  level?: Level;
}

export interface Topic {
  slug: string;
  title: string;
  level: Level;
  /** minutes */
  readTime: number;
  summary: string;
  tags: string[];
  /** Markdown body: the deep dive */
  body: string;
  /** Body split on level-2 headings, for the lesson stepper */
  sections: { title: string; md: string }[];
  /** What a 9+ yr candidate is expected to demonstrate */
  seniorSignals: string[];
  pitfalls: string[];
  questions: QA[];
}

export interface Category {
  id: string;
  title: string;
  icon: string;
  blurb: string;
  accent: string;
  topics: Topic[];
}
