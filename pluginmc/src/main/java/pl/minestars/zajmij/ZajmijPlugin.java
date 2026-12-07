package pl.minestars.zajmij;

import org.bukkit.Bukkit;
import org.bukkit.ChatColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.server.ServerListPingEvent;
import org.bukkit.plugin.java.JavaPlugin;

import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Locale;

public final class ZajmijPlugin extends JavaPlugin implements Listener {
    private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private final SecureRandom random = new SecureRandom();
    private String jdbcUrl;
    private String databaseUsername;
    private String databasePassword;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        if (!connectDatabase()) {
            getLogger().severe("Nie udało się połączyć z MySQL. Wyłączam plugin.");
            getServer().getPluginManager().disablePlugin(this);
            return;
        }
        getServer().getPluginManager().registerEvents(this, this);
        getLogger().info("MineStarsZajmij został uruchomiony.");
    }

    private boolean connectDatabase() {
        try {
            String host = getConfig().getString("database.host", "127.0.0.1");
            int port = getConfig().getInt("database.port", 3306);
            String database = getConfig().getString("database.name", "minestars");
            jdbcUrl = "jdbc:mysql://" + host + ":" + port + "/" + database
                    + "?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC&characterEncoding=utf8";
            databaseUsername = getConfig().getString("database.username", "minecraft");
            databasePassword = getConfig().getString("database.password", "");

            // Zwykły JDBC – bez HikariCP i bez puli połączeń.
            Class.forName("com.mysql.cj.jdbc.Driver");
            try (Connection connection = getConnection();
                 Statement statement = connection.createStatement()) {
                statement.executeUpdate("CREATE TABLE IF NOT EXISTS zajmij ("
                        + "username VARCHAR(16) NOT NULL PRIMARY KEY,"
                        + "code VARCHAR(32) NOT NULL UNIQUE,"
                        + "created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP"
                        + ") ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
            }
            return true;
        } catch (Exception exception) {
            getLogger().severe("Błąd połączenia z MySQL: " + exception.getMessage());
            return false;
        }
    }

    private Connection getConnection() throws SQLException {
        return DriverManager.getConnection(jdbcUrl, databaseUsername, databasePassword);
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!command.getName().equalsIgnoreCase("zajmij")) return false;
        if (!(sender instanceof Player player)) {
            sender.sendMessage("Ta komenda jest dostępna tylko w grze.");
            return true;
        }

        player.sendMessage(color("&7Generowanie kodu..."));
        String username = player.getName();
        Bukkit.getScheduler().runTaskAsynchronously(this, () -> {
            try {
                String code = createCode(username);
                Bukkit.getScheduler().runTask(this, () -> {
                    if (!player.isOnline()) return;
                    player.sendMessage(color("&8&m--------------------------------"));
                    player.sendMessage(color("&a&lMineStars &8» &fKod połączenia konta:"));
                    player.sendMessage(color("&e&l" + code));
                    player.sendMessage(color("&7Wpisz go w aplikacji MineStars."));
                    player.sendMessage(color("&7Kod jest ważny przez &e15 minut&7."));
                    player.sendMessage(color("&8&m--------------------------------"));
                });
            } catch (Exception exception) {
                getLogger().warning("Nie udało się wygenerować kodu dla " + username + ": " + exception.getMessage());
                Bukkit.getScheduler().runTask(this, () -> {
                    if (player.isOnline()) player.sendMessage(color("&cWystąpił błąd podczas generowania kodu. Spróbuj ponownie."));
                });
            }
        });
        return true;
    }

    private String createCode(String username) throws SQLException {
        String sql = "INSERT INTO zajmij (username, code, created_at) VALUES (?, ?, CURRENT_TIMESTAMP) "
                + "ON DUPLICATE KEY UPDATE code = VALUES(code), created_at = CURRENT_TIMESTAMP";
        try (Connection connection = getConnection()) {
            for (int attempt = 0; attempt < 10; attempt++) {
                String code = generateCode();
                try (PreparedStatement statement = connection.prepareStatement(sql)) {
                    statement.setString(1, username);
                    statement.setString(2, code);
                    statement.executeUpdate();
                    return code;
                } catch (SQLException exception) {
                    // Powtórz tylko przy kolizji unikalnego kodu. Pozostałe błędy przekaż wyżej.
                    if (!"23000".equals(exception.getSQLState())) throw exception;
                }
            }
        }
        throw new SQLException("Nie udało się wygenerować unikalnego kodu.");
    }

    private String generateCode() {
        int length = Math.max(6, Math.min(16, getConfig().getInt("codes.length", 8)));
        StringBuilder builder = new StringBuilder(length);
        for (int i = 0; i < length; i++) builder.append(ALPHABET.charAt(random.nextInt(ALPHABET.length())));
        return builder.toString();
    }

    @EventHandler
    public void onServerListPing(ServerListPingEvent event) {
        if (!getConfig().getBoolean("motd.enabled", true)) return;
        String line1 = getConfig().getString("motd.line1", "&aMineStars");
        String line2 = getConfig().getString("motd.line2", "&7Witaj na serwerze!");
        event.setMotd(color(line1) + "\n" + color(line2));
    }

    private String color(String text) {
        return ChatColor.translateAlternateColorCodes('&', text == null ? "" : text);
    }

    @Override
    public void onDisable() {
        // DriverManager nie utrzymuje puli połączeń; każde połączenie jest zamykane
        // automatycznie przez try-with-resources.
    }
}
