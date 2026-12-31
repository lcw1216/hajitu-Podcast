import { ExternalLink } from 'lucide-react'

// QOJ problem IDs in booklet order. Shared problems can have different letters across contests.
const ids: Record<string, number[]> = {
  '01': [18945, 18946, 18947, 18948, 18949, 18950, 18951, 18952, 18953, 18954, 18955, 18956, 18957],
  '02': [18945, 18946, 18948, 18939, 18949, 18950, 18940, 18951, 18953, 18941, 18954, 18955],
  '03': [19013, 19014, 19015, 19016, 19017, 19018, 19019, 19020, 19021, 19022, 19023, 19024, 19025],
  '04': [17753, 17754, 17755, 17756, 17757, 17758, 17759, 17760, 17761, 17762, 17763, 17764, 17765],
  '05': [10736, 10737, 10738, 10739, 10740, 10741, 10742, 10743, 10744, 10745, 10746, 10747, 10748],
  '06': [18428, 18429, 18430, 18431, 18432, 18433, 18434, 18435, 18436, 18437, 18438, 18439, 18440],
  '07': [6736, 6734, 6745, 6742, 6746, 6733, 6747, 6748, 6744, 6749, 6735],
  '08': [17342, 17343, 17344, 17345, 17346, 17347, 17348, 17349, 17350, 17351, 17352, 17353, 17354, 17355],
}

export function OfficialJudge({ slug, index, qojId }: { slug: string; index: number; qojId?: number }) {
  const id = qojId ?? ids[slug]?.[index]
  if (!id) return null
  return (
    <a href={'https://qoj.ac/problem/' + id} target="_blank" rel="noreferrer"
      className="inline-flex shrink-0 items-center gap-1 text-sm text-teal-700 hover:underline dark:text-teal-300">
      官方评测<ExternalLink className="size-3.5" />
    </a>
  )
}
