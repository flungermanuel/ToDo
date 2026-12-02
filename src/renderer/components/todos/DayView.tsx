import { useState } from 'react'
import { X } from 'lucide-react'
import {
  examsForDay,
  groupTodosByCategory,
  overdueTodos,
  todosForDay,
  todosWithoutDate
} from '@core/index'
import type { AppData, IsoDate } from '@shared/types'
import { useCollapsedCategories } from '@renderer/state/useCollapsedCategories'
import { useToday } from '@renderer/lib/dates'
import { CategorySection } from './CategorySection'
import { DayHints } from './DayHints'
import type { ListContext } from './listContext'
import { NewTodoForm } from './NewTodoForm'
import { TodoGroup } from './TodoGroup'

interface DayViewProps {
  data: AppData
  day: IsoDate
  list: ListContext
}

// Tagesansicht: Prüfungen und Deadlines des Tages, (nur heute) Überfälliges, Todos nach Kategorien,
// und – falls vorhanden – Todos ohne Datum.
// Kategorien ohne Todos an diesem Tag werden ausgeblendet, damit die Liste ruhig bleibt.
// Verwaltet werden sie in der Seitenleiste.
export function DayView({ data, day, list }: DayViewProps) {
  const today = useToday()
  const collapsed = useCollapsedCategories()
  // Kategorie-Filter: nur Ansicht, wird nicht gespeichert
  const [filterId, setFilterId] = useState<string | null>(null)
  const filterCategory = data.categories.find((c) => c.id === filterId) ?? null

  // Auch Kategorien, deren Todos alle erledigt sind, bleiben stehen – sonst verschwände
  // eine Kategorie genau in dem Moment, in dem man sie abschließt.
  const groups = groupTodosByCategory(data, todosForDay(data, day)).filter(
    (g) =>
      g.offen.length + g.erledigt.length > 0 &&
      (!filterCategory || g.category.id === filterCategory.id)
  )
  const overdue = (day === today ? overdueTodos(data, today) : []).filter(
    (t) => !filterCategory || t.categoryId === filterCategory.id
  )
  const withoutDate = todosWithoutDate(data)
  const deadlinesToday = list.deadlines.filter((v) => v.deadline.datum === day)
  const dayList: ListContext = { ...list, contextDay: day }

  return (
    <>
      <NewTodoForm
        categories={data.categories}
        defaultDate={day}
        onAdded={(categoryId) => collapsed.expand(categoryId)}
        filterId={filterCategory?.id ?? null}
        onFilterChange={setFilterId}
      />

      {filterCategory && (
        <button
          type="button"
          onClick={() => setFilterId(null)}
          className="mb-2 ml-[42px] flex items-center gap-1 text-xs text-fg-subtle hover:text-fg"
        >
          Nur „{filterCategory.name}“ <X className="size-3" aria-hidden />
          <span className="sr-only">Filter aufheben</span>
        </button>
      )}

      <DayHints
        exams={examsForDay(data, day)}
        deadlines={deadlinesToday}
        className="mb-2 px-3 pl-[42px]"
      />

      {overdue.length > 0 && (
        <TodoGroup title="Überfällig" tone="danger" todos={overdue} list={list} />
      )}

      {groups.length === 0 && overdue.length === 0 && (
        <p className="px-3 pb-2 pl-[42px] text-xs text-fg-subtle">
          {filterCategory
            ? `In „${filterCategory.name}“ ist ${day === today ? 'heute' : 'an diesem Tag'} nichts geplant.`
            : day === today
              ? 'Für heute ist nichts geplant.'
              : 'An diesem Tag ist nichts geplant.'}
        </p>
      )}

      <div className="mt-1">
        {groups.map((group) => {
          // Mit Filter immer aufgeklappt – man will ja genau diese Todos sehen
          const isCollapsed =
            !filterCategory && collapsed.isCollapsed(group.category.id, group.offen.length > 0)
          return (
            <CategorySection
              key={group.category.id}
              group={group}
              collapsed={isCollapsed}
              onToggle={() =>
                collapsed.toggle(
                  group.category.id,
                  collapsed.isCollapsed(group.category.id, group.offen.length > 0)
                )
              }
              list={dayList}
            />
          )
        })}
      </div>

      {withoutDate.length > 0 && !filterCategory && (
        <TodoGroup title="Ohne Datum" todos={withoutDate} list={list} defaultCollapsed />
      )}
    </>
  )
}
