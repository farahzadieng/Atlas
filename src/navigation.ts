export type Page =
  | 'dashboard'
  | 'projects'
  | 'project'
  | 'planner'
  | 'prompts'
  | 'inbox'
  | 'settings'

export interface NavigationEntry {
  page: Page
  selected: string
  cardId: string | null
  index: number
  previousPage?: Page
}

export const initialEntry: NavigationEntry = {
  page: 'dashboard',
  selected: '',
  cardId: null,
  index: 0,
}
