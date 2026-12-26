package com.mdkpersonalcoaching.loggen

import android.app.job.JobInfo
import android.app.job.JobScheduler
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = android.app.Application::class)
class VerzendTaakTest {
    @Test fun `de taak voor als de app dicht is wacht op internet en blijft na een herstart`() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val planner = TaakPlanner(context)
        val taken = context.getSystemService(JobScheduler::class.java)
        planner.plan(); planner.plan()
        assertEquals(1, taken.allPendingJobs.size)
        val taak = taken.getPendingJob(TaakPlanner.ID)!!
        assertEquals(JobInfo.NETWORK_TYPE_ANY, taak.networkType)
        assertTrue(taak.isPersisted)
        assertEquals(VerzendTaak::class.java.name, taak.service.className)
        planner.stop()
        assertNull(taken.getPendingJob(TaakPlanner.ID))
    }
}
