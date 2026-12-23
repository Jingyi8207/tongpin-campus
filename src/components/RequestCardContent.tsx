import { requestCardView } from '../requestCard'

export default function RequestCardContent({ activity, details }: { activity: string; details: string }) {
  const card = requestCardView(activity, details)
  return <div className="request-card-content">
    {card.summary && <p className="request-card-summary">{card.summary}</p>}
    {card.keywords.length > 0 && <div className="request-card-keywords">{card.keywords.map(keyword => <span key={keyword}>{keyword}</span>)}</div>}
    {card.selfTraits.length > 0 && <p className="request-card-traits"><b>本人</b>{card.selfTraits.join('、')}</p>}
    {card.partnerPreferences.length > 0 && <p className="request-card-traits"><b>期待搭子</b>{card.partnerPreferences.join('、')}</p>}
  </div>
}
