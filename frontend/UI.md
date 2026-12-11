# UI conventions

Every page is built from the same pieces, so it looks and behaves the same everywhere.
Use the components in `src/ui.jsx` instead of writing the markup by hand, and the tokens in
`src/styles.css` (`var(--accent)`, `var(--muted)`, …) instead of literal colors. No inline `style={{…}}`
except for values computed at runtime, such as bar widths or chart colors.

`npm run lint` runs before every Docker build. It fails on a component or helper that is used but not imported.

## Components (`src/ui.jsx`)

| Need | Use | Rule |
|---|---|---|
| Any button with text | `<Button variant size busy busyLabel icon>` | `variant`: `primary` (the one main action), `danger` (confirm a deletion), `danger-outline` (remove a line inside a form), `ghost`; `size="sm"` for secondary actions in a toolbar or row |
| Button with only an icon | `<IconButton icon label ghost>` | `label` is required: it is the tooltip and what screen readers read |
| End of a form | `<FormActions onCancel busy submitLabel>` | Cancelar then the primary submit, on the right. Extra buttons go in as children, on the left |
| Actions of a table row | `<RowMenu label>` + `<RowMenuItem icon danger as>` | Several actions go in the ⋮ menu (Editar first, Excluir last and `danger`). A single action is a `size="sm"` Button. The menu closes when an item is picked |
| Tabs at the top of a page | `<Tabs label value onChange options>` | Keep the tab in the URL (`useUrlState`) so reload and back keep it. `count` shows a pill |
| Number cards | `<section className="stats">` + `<Stat label value format tone>` | `tone="warn"` only colors when the value is above 0; `tone="accent"` for the headline result |
| Loading | `<SkeletonRows rows>` | |
| Load failed | `<ErrorRetry query>` | Every list, always with "Tentar novamente" |
| Nothing to show | `<EmptyState title hint>` | Separate texts for "no data yet" and "nothing matches the filters" |
| Status / state | `<StatusTag status label tone>` | `tone`: `ok`, `warn`, `bad`, `info`, `neutral` |
| Dialogs | `<Modal>` with `<form className="editor-form">` and an `<h2>` | Guard unsaved changes with `useDiscardGuard` |
| Money field | `<MoneyInput>` | |
| Attaching files | `<FileAttachments files onAdd onRemove onReject accept>` | Never a bare `<input type="file">`. Same look whether the record is saved (upload at once) or not yet (files sent on save) |
| Feedback | `useToast()` → `success` / `error` / `info` | Every save, delete and failure gives a toast |

## Behavior

- **Deleting a record**: the hooks `useUndoableDelete*` hide it at once and show "Desfazer" for 6 s.
  Use `ConfirmDialog` only when it cannot be undone or affects others (statuses, roles, discarding a message).
- **Saving**: the submit button shows its busy state (`Salvando...`), the modal closes, and a toast confirms.
- **Filters and tabs** live in the URL (`useUrlState`); "Limpar filtros" appears when any is set.
- **Text**: sentence case in Portuguese ("Nova despesa", "Solicitações de acesso"); "+ Novo X" for create buttons.
- **Dates and numbers**: `formatDate`, `formatDateTime`, `money`, `fileSize`, `relativeAge`, `todayIso` from
  `src/lib/format.js`; month helpers (`monthLabel`, `shiftMonth`, `currentMonthKey`) from `src/lib/finance.js`.
- **Tables**: `className="records-table"` (add `fit` for tables with few columns). Every `<td>` has a
  `data-label`, because on phones the rows turn into cards.
- **Icons**: `src/components/icons.jsx` only; inside buttons they are sized by the CSS.
