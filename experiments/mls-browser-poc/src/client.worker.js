import init, {
  add_member,
  clear_client,
  create_group,
  decrypt_message,
  encrypt_message,
  generate_key_package,
  initialize,
  join_group,
  process_commit,
  public_identity_key,
  current_epoch,
  refresh_epoch,
  remove_second_member,
} from "../pkg/mls_browser_poc.js";

const initialized = init();

const commands = {
  initialize,
  create_group,
  generate_key_package,
  add_member,
  join_group,
  encrypt_message,
  decrypt_message,
  process_commit,
  public_identity_key,
  current_epoch,
  refresh_epoch,
  remove_second_member,
  clear_client,
};

self.addEventListener("message", async ({ data }) => {
  const { id, command, args = [] } = data;
  try {
    await initialized;
    const value = await commands[command](...args);
    self.postMessage({ id, value });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
});
