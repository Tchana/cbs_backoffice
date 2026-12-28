/** The language of the emails this person receives. */
const EmailLanguageSelect = ({ value, onChange, className }) => (
  <select value={value || "fr"} onChange={(e) => onChange(e.target.value)} className={className}>
    <option value="fr">Français</option>
    <option value="en">English</option>
  </select>
);

export default EmailLanguageSelect;
