// Without a getContacts option, everyone may contact everyone
function mayContact(socket, userId) {
  const { contacts } = socket.data;
  return !contacts || contacts.has(String(userId));
}

module.exports = { mayContact };
