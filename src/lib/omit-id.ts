export function omitId<T extends { id?: string }>(record: T): Omit<T, "id"> {
  const copy = { ...record };
  delete copy.id;
  return copy;
}
