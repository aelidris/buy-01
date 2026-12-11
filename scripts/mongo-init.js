const serviceUsers = [
  ['buy01_users', 'buy01_user_service', 'MONGO_USER_PASSWORD'],
  ['buy01_products', 'buy01_product_service', 'MONGO_PRODUCT_PASSWORD'],
  ['buy01_media', 'buy01_media_service', 'MONGO_MEDIA_PASSWORD'],
];

for (const [database, user, passwordVariable] of serviceUsers) {
  const password = process.env[passwordVariable];
  if (!password) throw new Error('Missing ' + passwordVariable);
  db.getSiblingDB(database).createUser({
    user,
    pwd: password,
    roles: [{ role: 'readWrite', db: database }],
  });
}
