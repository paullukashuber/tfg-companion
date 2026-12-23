package dev.tfgcompanion;

import com.mojang.logging.LogUtils;
import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.fml.DistExecutor;
import net.minecraftforge.fml.common.Mod;
import org.slf4j.Logger;

@Mod(TfgCompanion.ID)
public final class TfgCompanion {
    public static final String ID = "tfgcompanion";
    public static final Logger LOG = LogUtils.getLogger();

    public TfgCompanion() {
        // Everything lives behind the client class so a dedicated server that has the jar by accident still starts.
        DistExecutor.unsafeRunWhenOn(Dist.CLIENT, () -> CompanionClient::init);
    }
}
