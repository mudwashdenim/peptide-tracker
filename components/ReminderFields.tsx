export function ReminderFields() {
  return <><label>Alert at<input type="time" name="time" defaultValue="09:00" required /></label>
    <label className="check"><input type="checkbox" name="discreet" value="1" defaultChecked /> Hide the peptide and dose</label></>;
}
