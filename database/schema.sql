CREATE DATABASE IF NOT EXISTS minestars CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE minestars;

CREATE TABLE IF NOT EXISTS users (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 email VARCHAR(190) NOT NULL UNIQUE,
 password_hash VARCHAR(255) NOT NULL,
 minecraft_username VARCHAR(16) NULL UNIQUE,
 mcoins BIGINT NOT NULL DEFAULT 100,
 level INT UNSIGNED NOT NULL DEFAULT 1,
 experience INT UNSIGNED NOT NULL DEFAULT 0,
 health INT UNSIGNED NOT NULL DEFAULT 100,
 hunger INT UNSIGNED NOT NULL DEFAULT 100,
 energy INT UNSIGNED NOT NULL DEFAULT 100,
 position_x INT NOT NULL DEFAULT 32,
 position_y INT NOT NULL DEFAULT 32,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS zajmij (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 username VARCHAR(16) NOT NULL,
 code VARCHAR(32) NOT NULL UNIQUE,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_zajmij_created(created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS inventory (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 item_key VARCHAR(64) NOT NULL,
 item_name VARCHAR(100) NOT NULL,
 rarity ENUM('common','uncommon','rare','epic','legendary') NOT NULL DEFAULT 'common',
 quantity INT UNSIGNED NOT NULL DEFAULT 1,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY uq_inventory_item(user_id,item_key),
 CONSTRAINT fk_inventory_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS quests (
 id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 quest_key VARCHAR(64) NOT NULL UNIQUE,
 title VARCHAR(120) NOT NULL,
 description VARCHAR(255) NOT NULL,
 reward INT UNSIGNED NOT NULL,
 target INT UNSIGNED NOT NULL DEFAULT 1,
 active TINYINT(1) NOT NULL DEFAULT 1,
 sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_quests (
 user_id BIGINT UNSIGNED NOT NULL,
 quest_id INT UNSIGNED NOT NULL,
 progress INT UNSIGNED NOT NULL DEFAULT 0,
 claimed TINYINT(1) NOT NULL DEFAULT 0,
 PRIMARY KEY(user_id,quest_id),
 CONSTRAINT fk_user_quests_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
 CONSTRAINT fk_user_quests_quest FOREIGN KEY(quest_id) REFERENCES quests(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS shop_products (
 id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 product_key VARCHAR(64) NOT NULL UNIQUE,
 name VARCHAR(100) NOT NULL,
 description VARCHAR(255) NOT NULL,
 price INT UNSIGNED NOT NULL,
 rarity ENUM('common','uncommon','rare','epic','legendary') NOT NULL DEFAULT 'common',
 item_key VARCHAR(64) NOT NULL,
 active TINYINT(1) NOT NULL DEFAULT 1,
 sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS coin_transactions (
 id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
 user_id BIGINT UNSIGNED NOT NULL,
 amount BIGINT NOT NULL,
 reason VARCHAR(190) NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_coin_user_created(user_id,created_at),
 CONSTRAINT fk_coin_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

INSERT IGNORE INTO quests(quest_key,title,description,reward,target,sort_order) VALUES
 ('link-account','Połącz konto Minecraft','Połącz postać z serwerem Minecraft',50,1,1),
 ('daily-visit','Odwiedź świat','Zaloguj się do MineStars i odwiedź swój świat',15,1,2),
 ('first-steps','Pierwsze kroki','Przejdź 20 kratek w świecie',25,20,3);

INSERT IGNORE INTO shop_products(product_key,name,description,price,rarity,item_key,sort_order) VALUES
 ('forest-cape','Peleryna Leśnego Wędrowca','Kosmetyczna peleryna w kolorach natury',250,'rare','cape-forest',1),
 ('emerald-aura','Szmaragdowa aura','Efekt kosmetyczny wokół postaci',400,'epic','aura-emerald',2),
 ('golden-pet','Złoty towarzysz','Mały złoty towarzysz do profilu',600,'legendary','pet-golden',3);

CREATE TABLE IF NOT EXISTS world_blocks (
 user_id BIGINT UNSIGNED NOT NULL,
 x SMALLINT UNSIGNED NOT NULL,
 y SMALLINT UNSIGNED NOT NULL,
 block_key VARCHAR(64) NOT NULL,
 PRIMARY KEY(user_id,x,y),
 CONSTRAINT fk_world_blocks_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Starter blocks for accounts created before this world update.
INSERT INTO inventory(user_id,item_key,item_name,rarity,quantity)
SELECT id,'block-dirt','Ziemia','common',24 FROM users
ON DUPLICATE KEY UPDATE quantity=GREATEST(quantity,24);
INSERT INTO inventory(user_id,item_key,item_name,rarity,quantity)
SELECT id,'block-stone','Kamień','common',16 FROM users
ON DUPLICATE KEY UPDATE quantity=GREATEST(quantity,16);
INSERT INTO inventory(user_id,item_key,item_name,rarity,quantity)
SELECT id,'block-wood','Drewno','uncommon',12 FROM users
ON DUPLICATE KEY UPDATE quantity=GREATEST(quantity,12);

CREATE TABLE IF NOT EXISTS world_removed (
 user_id BIGINT UNSIGNED NOT NULL,
 x SMALLINT UNSIGNED NOT NULL,
 y SMALLINT UNSIGNED NOT NULL,
 PRIMARY KEY(user_id,x,y),
 CONSTRAINT fk_world_removed_user FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
