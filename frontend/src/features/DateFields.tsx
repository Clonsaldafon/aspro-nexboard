import type { Task } from '../shared/api'

export type Dates = Pick<Task, 'start_date' | 'due_date'>

export function invalidDates({ start_date, due_date }: Dates) {
  return !!(start_date && due_date && start_date > due_date)
}

export function DateFields({
  values,
  edit,
}: {
  values: Dates
  edit: (name: keyof Dates, value: string | null) => void
}) {
  return (
    <>
      <div className="fieldPair">
        <label>
          Дата начала
          <input
            type="date"
            max={values.due_date ?? '9999-12-31'}
            value={values.start_date ?? ''}
            onChange={(e) => edit('start_date', e.target.value || null)}
          />
        </label>
        <label>
          Срок
          <input
            type="date"
            min={values.start_date ?? '0001-01-01'}
            max="9999-12-31"
            value={values.due_date ?? ''}
            onChange={(e) => edit('due_date', e.target.value || null)}
          />
        </label>
      </div>
      {invalidDates(values) && (
        <p className="error" role="alert">
          Дата начала не может быть позже срока выполнения
        </p>
      )}
    </>
  )
}
