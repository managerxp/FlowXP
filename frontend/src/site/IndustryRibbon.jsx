/*
 * One line of the industries FlowXP is built for, drifting left under the home hero. Each is a real link to its page. The list is
 * drawn twice so the loop has no seam; the copy is hidden from assistive technology and from tab order. With reduced motion it
 * stops and shows once, wrapped (see .ribbon in site.css).
 */
import { Link } from 'react-router-dom';
import { READY } from './industries/data.js';

const List = ({ copy = false }) => (
  <ul className="ribbon-list" {...(copy ? { 'aria-hidden': 'true' } : {})}>
    {READY.map((k) => (
      <li key={k.slug}><Link to={`/industries/${k.slug}`} {...(copy ? { tabIndex: -1 } : {})}>{k.label}</Link></li>
    ))}
  </ul>
);

const IndustryRibbon = () => (
  <nav aria-label="Industries" className="ribbon">
    <div className="ribbon-track"><List /><List copy /></div>
  </nav>
);

export default IndustryRibbon;
