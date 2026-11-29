export interface Puzzle {
  id: string
  fen: string
  solution: string[] // UCI moves, starting with the side to move
  title: string
  rating?: number
  theme?: string
}

export const PUZZLES: Puzzle[] = [
  {
    id: 'p1',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
    solution: ['h5f7'],
    title: 'Scholar’s mate',
    rating: 400,
    theme: 'Mate in 1',
  },
  {
    id: 'p2',
    fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
    solution: ['e1e8'],
    title: 'Back-rank mate',
    rating: 600,
    theme: 'Mate in 1',
  },
  {
    id: 'p4',
    fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3',
    solution: ['f1c4'],
    title: 'Develop the bishop',
    rating: 300,
    theme: 'Best move',
  },
  {
    id: 'p5',
    fen: '8/8/8/3k4/8/8/8/3K3R w - - 0 1',
    solution: ['h1h5'],
    title: 'Rook check',
    rating: 200,
    theme: 'Check',
  },
]
