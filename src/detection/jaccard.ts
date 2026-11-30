const EMPTY_SIZE = 0;
const INCREMENT_STEP = 1;
const ZERO_SIMILARITY = 0;

function countCommonElements<T>(setA: Set<T>, setB: Set<T>): number {
  const [smallerSet, largerSet] = setA.size <= setB.size ? [setA, setB] : [setB, setA];

  let commonCount = EMPTY_SIZE;
  for (const element of smallerSet) {
    if (largerSet.has(element)) {
      commonCount += INCREMENT_STEP;
    }
  }
  return commonCount;
}

export function calculateJaccardSimilarity<T>(setA: Set<T>, setB: Set<T>): number {
  const isBothEmpty = setA.size === EMPTY_SIZE && setB.size === EMPTY_SIZE;
  if (isBothEmpty) {
    return ZERO_SIMILARITY;
  }

  const isEitherEmpty = setA.size === EMPTY_SIZE || setB.size === EMPTY_SIZE;
  if (isEitherEmpty) {
    return ZERO_SIMILARITY;
  }

  const intersectionSize = countCommonElements(setA, setB);
  const unionSize = setA.size + setB.size - intersectionSize;
  const isUnionEmpty = unionSize === EMPTY_SIZE;
  if (isUnionEmpty) {
    return ZERO_SIMILARITY;
  }

  return intersectionSize / unionSize;
}

// Dice counts common elements twice, so two short texts sharing most of their words score high
export function calculateDiceSimilarity<T>(setA: Set<T>, setB: Set<T>): number {
  const isEitherEmpty = setA.size === EMPTY_SIZE || setB.size === EMPTY_SIZE;
  if (isEitherEmpty) {
    return ZERO_SIMILARITY;
  }

  return (2 * countCommonElements(setA, setB)) / (setA.size + setB.size);
}
