export const LEAVE_TYPES = [
  { value: 'VL', label: 'Vacation Leave' },
  { value: 'SL', label: 'Sick Leave' },
  { value: 'EL', label: 'Emergency Leave' },
  { value: 'OL', label: 'Other' },
]

export const getLeaveTypeLabel = (value) =>
  LEAVE_TYPES.find((type) => type.value === value)?.label || value || 'Leave'