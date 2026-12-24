// Without a getContacts option, everyone may contact everyone.
// With it, both people must have each other in their list. With oneWayContacts, only the sender's list counts.
function mayContact(socket, userId) {
  const { contacts, oneWay, user } = socket.data;
  if (!contacts) return true;
  if (!contacts.has(String(userId))) return false;
  if (oneWay) return true;
  const { sockets, adapter } = socket.nsp;
  const theirs = [...(adapter.rooms.get(`user:${userId}`) || [])];
  return theirs.length > 0 && theirs.every((id) => sockets.get(id)?.data.contacts?.has(user.id));
}

module.exports = { mayContact };
