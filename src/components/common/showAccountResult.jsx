import { Modal, Typography, notification } from "antd";
import { GOLD } from "../../constants/colors";

/** Says whether the new person received their sign-in details; if not, shows them to the admin once. */
export function showAccountResult(email, { emailSent, emailError, temporaryPassword }) {
  if (emailSent) {
    notification.success({ message: "Account created", description: `The sign-in details were emailed to ${email}.` });
    return;
  }
  Modal.warning({
    okButtonProps: { style: { background: GOLD[500] } },
    title: "Account created, but no email was sent",
    content: (
      <div>
        <p>Give these sign-in details to the person. The password is not shown again.</p>
        <p>Email: <Typography.Text copyable>{email}</Typography.Text></p>
        <p>Temporary password: <Typography.Text copyable code>{temporaryPassword}</Typography.Text></p>
        <p>They will choose their own password at the first sign-in.</p>
        {emailError && <p>Reason: {emailError}</p>}
      </div>
    ),
  });
}
